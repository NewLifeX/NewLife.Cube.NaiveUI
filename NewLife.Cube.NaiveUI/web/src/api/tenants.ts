/**
 * 租户专用请求（SPA-12）。
 *
 * - 不注册 onResponseError：错误由租户页/顶栏按后端真实 message 局部提示，避免与全局
 *   `cube:api-error` 监听重复弹窗；401 仍走默认的 `cube:unauthorized`，保持全局登录跳转。
 * - 已安装共享包 0.2.0 的 `user.switchTenant` 把 tenantId 放 JSON 体，且没有读取成员关系的方法，
 *   而后端 `SwitchTenant(Int32 tenantId)` 按查询字符串绑定，因此这里直连请求层。
 * - 与全局客户端一样不设置 withCredentials：同源部署由浏览器自动带 Cookie，跨源部署二者行为一致。
 */
import { ref } from 'vue';
import { clearPageMetaCache, createApiClient, createRequest } from '@newlifex/cube';
import cubeApi from '@/api';
import { languageHeaders } from '@/utils/language';
import {
  assertSwitchSucceeded,
  buildSwitchTenantRequest,
  parseTenantsResponse,
  type TenantMembershipResult,
} from '@/utils/myTenants';
import { saveTenant, tenantHeaders } from '@/utils/tenant';

type TenantRequest = ReturnType<typeof createRequest>;

let readRequest: TenantRequest | null = null;
let switchRequest: TenantRequest | null = null;

/**
 * 正在进行的切换目标（0 表示管理后台）；null 表示空闲。
 *
 * 顶栏与「我的租户」页共用这一把锁：进行中所有切换入口都应禁用。
 * 成功后保持锁定直到整页刷新，失败时释放。
 */
export const switchingTenantId = ref<number | null>(null);

/** 已有切换在进行时拒绝重复调用 */
export class TenantSwitchBusyError extends Error {
  constructor() {
    super('A tenant switch is already in progress.');
    this.name = 'TenantSwitchBusyError';
  }
}

function buildRequest(withTenantHeader: boolean): TenantRequest {
  const client = createApiClient({
    baseURL: '',
    tokenManager: cubeApi.tokenManager,
    additionalRequestHeaders: () => ({ ...languageHeaders(), ...(withTenantHeader ? tenantHeaders() : {}) }),
  });
  return createRequest(client);
}

/**
 * 读取当前用户的全部租户成员关系（含停用成员关系与停用租户，不分页）。
 *
 * 204、HTML 错页、空体、缺 `items` 等无效响应一律抛错，不会被当作“未开启多租户”。
 *
 * @returns 归一化后的成员关系
 */
export async function fetchTenants(): Promise<TenantMembershipResult> {
  readRequest ??= buildRequest(true);
  const body = await readRequest<unknown>({ url: '/Auth/Tenants', method: 'get' });
  return parseTenantsResponse(body);
}

/**
 * 切换租户。0=管理后台（仅系统管理员），必须原样下发。
 *
 * 租户解析优先级为 X-Tenant > X-Tenant-Id > 查询参数 > Cookie，所以切换请求不携带旧租户头。
 * 只有响应 `code === 0` 且 `data === true` 才算成功：随后清除本地保存的旧租户编码，
 * 由调用方整页刷新，让服务端 HttpOnly Cookie 决定当前租户；其余响应一律抛错，不清缓存。
 *
 * @param tenantId 目标租户编号
 * @throws TenantSwitchBusyError 已有切换在进行
 */
export async function switchTenant(tenantId: number): Promise<void> {
  if (switchingTenantId.value !== null) throw new TenantSwitchBusyError();
  const { params } = buildSwitchTenantRequest(tenantId);
  switchingTenantId.value = tenantId;
  try {
    switchRequest ??= buildRequest(false);
    const body = await switchRequest<unknown>({ url: '/Auth/SwitchTenant', method: 'post', params });
    assertSwitchSucceeded(body);
  } catch (error) {
    switchingTenantId.value = null;
    throw error;
  }
  saveTenant('');
  clearPageMetaCache();
}
