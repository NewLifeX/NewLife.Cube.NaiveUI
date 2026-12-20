/**
 * 我的租户：/Auth/Tenants 归一、可切换判定与错误提取（SPA-12）。
 *
 * 后端 GET /Auth/Tenants 返回当前用户的全部成员关系（含停用成员关系与停用租户）；
 * 切换以后端计算的 canSwitch 为准，前端不自行放宽。tenantId=0 是合法值（系统管理员回管理后台）。
 */

/** 租户成员关系（对齐 /Auth/Tenants 的 items） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code: string;
  /** 租户名称 */
  name: string;
  /** 成员关系是否启用 */
  enable: boolean;
  /** 租户本身是否启用 */
  tenantEnable: boolean;
  /** 租户内角色名称 */
  roleNames: string;
  /** 加入时间原值 */
  joinTime: string;
  /** 是否当前租户 */
  isCurrent: boolean;
  /** 后端是否允许切换 */
  canSwitch: boolean;
}

/** /Auth/Tenants 响应体 */
export interface TenantMembershipResult {
  /** 是否开启多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId: number;
  /** 是否系统管理员 */
  isSystemAdmin: boolean;
  /** 全部成员关系，不分页 */
  items: TenantMembership[];
}

/** /Auth/Info 中与当前租户展示相关的字段 */
export interface TenantUserLike {
  tenantId?: number;
  tenantCode?: string;
  tenantName?: string;
  isSystemAdmin?: boolean;
}

/** 当前租户展示信息 */
export interface CurrentTenantView {
  /** 是否处于管理后台（tenantId=0） */
  isAdminConsole: boolean;
  /** 租户名称；管理后台为空，由界面显示「管理后台」 */
  name: string;
  /** 租户编码 */
  code: string;
}

/** 切换请求参数：tenantId 走查询字符串，不放请求体 */
export interface SwitchTenantRequest {
  params: { tenantId: number };
}

/** 读取对象字段：精确命中优先，兼容 PascalCase 序列化 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? source[key] : undefined;
}

function toText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** 租户显示名：名称 → 编码 → #编号 */
export function tenantName(item: TenantMembership): string {
  return item.name || item.code || `#${item.tenantId}`;
}

/** 是否当前租户：显式 isCurrent 优先，其次比较当前租户编号 */
export function isCurrentTenant(item: TenantMembership, currentTenantId?: number): boolean {
  if (item.isCurrent) return true;
  const current = Number(currentTenantId ?? 0);
  return current > 0 && item.tenantId === current;
}

/**
 * 是否允许切换：只信任后端 canSwitch，并排除当前租户。
 *
 * 系统管理员即使成员关系停用，只要租户启用后端也会下发 canSwitch=true。
 */
export function canSwitchTenant(item: TenantMembership, currentTenantId?: number): boolean {
  return item.canSwitch && !isCurrentTenant(item, currentTenantId);
}

/** 成员关系与租户是否同时启用 */
export function isMembershipEnabled(item: TenantMembership): boolean {
  return item.enable && item.tenantEnable;
}

/**
 * 状态/停用原因词条键：租户停用优先于成员关系停用。
 *
 * @returns `tenant.statusEnabled`、`tenant.statusTenantDisabled` 或 `tenant.statusMemberDisabled`
 */
export function membershipStatusKey(item: TenantMembership): string {
  if (!item.tenantEnable) return 'tenant.statusTenantDisabled';
  if (!item.enable) return 'tenant.statusMemberDisabled';
  return 'tenant.statusEnabled';
}

/**
 * 停用原因词条键；启用状态为空串。
 *
 * 后端没有独立的停用原因字段，原因由租户/成员关系两个启用位推导。
 * 原因只描述“为什么停用”，是否可切换由 canSwitch 另行决定（系统管理员的停用成员关系可能仍可切换）。
 */
export function disableReasonKey(item: TenantMembership): string {
  if (!item.tenantEnable) return 'tenant.reasonTenantDisabled';
  if (!item.enable) return 'tenant.reasonMemberDisabled';
  return '';
}

/** 系统管理员不在管理后台时，提供「返回管理后台」入口 */
export function showReturnToConsole(result: TenantMembershipResult | null | undefined): boolean {
  return !!result && result.enableTenant && result.isSystemAdmin && result.currentTenantId !== 0;
}

/**
 * 解析当前租户。
 *
 * 系统管理员进入本人非成员的租户时，items 中没有对应条目，名称回退 /Auth/Info 的 tenantName。
 *
 * @param result /Auth/Tenants 归一结果
 * @param user /Auth/Info 的用户信息
 * @returns 当前租户展示信息
 */
export function resolveCurrentTenant(
  result: TenantMembershipResult | null | undefined,
  user?: TenantUserLike | null,
): CurrentTenantView {
  const currentId = result ? result.currentTenantId : Number(user?.tenantId ?? 0);
  const item = result?.items.find((row) => isCurrentTenant(row, currentId));
  if (item) return { isAdminConsole: false, name: tenantName(item), code: item.code };
  if (currentId <= 0) return { isAdminConsole: true, name: '', code: '' };
  const sameTenant = Number(user?.tenantId ?? 0) === currentId;
  const code = sameTenant ? toText(user?.tenantCode) : '';
  const name = (sameTenant ? toText(user?.tenantName) : '') || code || `#${currentId}`;
  return { isAdminConsole: false, name, code };
}

/** 加入时间文本：空值与 0001-01-01 占位显示 '-' */
export function formatJoinTime(value?: string | null): string {
  const text = toText(value);
  if (!text || text.startsWith('0001-01-01')) return '-';
  return text.replace('T', ' ').replace(/\.\d+$/, '');
}

/**
 * 构造切换请求参数。
 *
 * tenantId=0 合法（管理后台），必须原样保留，不能按真值过滤；非整数或负数视为非法。
 *
 * @param tenantId 目标租户编号
 * @returns 查询参数
 */
export function buildSwitchTenantRequest(tenantId: number): SwitchTenantRequest {
  if (!Number.isInteger(tenantId) || tenantId < 0) throw new RangeError(`Invalid tenantId: ${tenantId}`);
  return { params: { tenantId } };
}

/** 响应形态不符合契约（204、HTML 错页、空体、缺字段、code≠0、data 不为 true 等） */
export class InvalidTenantResponseError extends Error {
  constructor(message = '') {
    super(message);
    this.name = 'InvalidTenantResponseError';
  }
}

function bodyMessage(body: unknown): string {
  return body && typeof body === 'object' ? readText((body as Record<string, unknown>).message) : '';
}

function requireBoolean(source: Record<string, unknown>, name: string, owner: string): boolean {
  const value = pick(source, name);
  if (typeof value !== 'boolean') throw new InvalidTenantResponseError(`${owner}.${name} must be a boolean`);
  return value;
}

function requireInt(source: Record<string, unknown>, name: string, owner: string, min: number): number {
  const value = pick(source, name);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
    throw new InvalidTenantResponseError(`${owner}.${name} must be an integer >= ${min}`);
  }
  return value;
}

/** 严格解析一条成员关系：必需字段缺失或类型不对直接判定响应无效，不能用默认值掩盖（例如缺 canSwitch 会被当成不可切换） */
function parseMembership(value: unknown, index: number): TenantMembership {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidTenantResponseError(`items[${index}] must be an object`);
  const item = value as Record<string, unknown>;
  const owner = `items[${index}]`;
  const isCurrent = pick(item, 'isCurrent');
  if (isCurrent !== undefined && typeof isCurrent !== 'boolean') throw new InvalidTenantResponseError(`${owner}.isCurrent must be a boolean`);
  return {
    tenantId: requireInt(item, 'tenantId', owner, 1),
    code: toText(pick(item, 'code')),
    name: toText(pick(item, 'name')),
    enable: requireBoolean(item, 'enable', owner),
    tenantEnable: requireBoolean(item, 'tenantEnable', owner),
    roleNames: toText(pick(item, 'roleNames')),
    joinTime: toText(pick(item, 'joinTime')),
    isCurrent: isCurrent === true,
    canSwitch: requireBoolean(item, 'canSwitch', owner),
  };
}

/**
 * 校验并解析 GET /Auth/Tenants 响应体（`{ code: 0, data: { enableTenant, currentTenantId, isSystemAdmin, items } }`）。
 *
 * 204、HTML 错页、空体、code≠0、data 缺失，以及必需字段（`enableTenant`、`currentTenantId`、`isSystemAdmin`、
 * `items` 及每条成员关系的 `tenantId/enable/tenantEnable/canSwitch`）缺失或类型不符，都视为无效响应并抛错：
 * 绝不能当作“未开启多租户”“没有加入租户”，也不能把缺失的 currentTenantId 默认成 0 而把租户内管理员显示成在管理后台。
 *
 * @param body 请求层解出的 ApiResponse
 * @returns 解析结果
 * @throws InvalidTenantResponseError 响应不符合契约
 */
export function parseTenantsResponse(body: unknown): TenantMembershipResult {
  if (!body || typeof body !== 'object') throw new InvalidTenantResponseError();
  const response = body as Record<string, unknown>;
  const message = bodyMessage(body);
  if (response.code !== 0) throw new InvalidTenantResponseError(message);
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new InvalidTenantResponseError(message);
  const payload = data as Record<string, unknown>;

  const rawItems = pick(payload, 'items');
  if (!Array.isArray(rawItems)) throw new InvalidTenantResponseError(message);
  return {
    enableTenant: requireBoolean(payload, 'enableTenant', 'data'),
    currentTenantId: requireInt(payload, 'currentTenantId', 'data', 0),
    isSystemAdmin: requireBoolean(payload, 'isSystemAdmin', 'data'),
    items: rawItems.map((item, index) => parseMembership(item, index)),
  };
}

/**
 * 确认 POST /Auth/SwitchTenant 真正成功：必须 `code === 0` 且 `data === true`。
 *
 * @param body 请求层解出的 ApiResponse
 * @throws InvalidTenantResponseError 204、HTML 错页、空体、`data:false`、`code≠0` 等一律按失败
 */
export function assertSwitchSucceeded(body: unknown): void {
  if (!body || typeof body !== 'object') throw new InvalidTenantResponseError();
  const response = body as Record<string, unknown>;
  if (response.code !== 0 || response.data !== true) throw new InvalidTenantResponseError(bodyMessage(body));
}

/** 请求失败的归一化描述 */
export interface TenantRequestFailure {
  /** 是否未授权（401）。交给全局登录跳转处理，页面不再重复提示 */
  unauthorized: boolean;
  /** 页面内展示的消息；后端消息优先，无消息时为回退文案 */
  message: string;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 归一化租户请求错误。
 *
 * 兼容业务错误（ApiError，HTTP 200 + code≠0）、HTTP 4xx/5xx（axios 错误，业务体在 response.data）
 * 与网络错误；后端真实 message 优先，其次 description，最后回退到调用方给的本地化文案。
 *
 * @param error 捕获到的异常
 * @param fallback 无后端消息时的回退文案
 * @param networkFallback 网络错误文案
 * @returns 归一化失败描述
 */
export function describeTenantFailure(error: unknown, fallback: string, networkFallback: string): TenantRequestFailure {
  const err = (error && typeof error === 'object' ? error : {}) as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    response?: { status?: unknown; data?: unknown; message?: unknown; code?: unknown };
  };

  const status = Number(err.response?.status);
  // 只有 HTTP 401 与数值业务码 401/4001 由共享请求层触发全局登录跳转，页面不再重复提示；
  // 其它失败（含字符串形式的码、非预期形态）一律在页内显示错误，不静默吞掉
  const numericCode = err.name === 'ApiError' && typeof err.code === 'number' ? err.code : NaN;
  if (status === 401 || numericCode === 401 || numericCode === 4001) return { unauthorized: true, message: '' };

  // 响应形态无效：有后端消息用后端消息，否则回退本地化文案
  if (err.name === 'InvalidTenantResponseError') {
    return { unauthorized: false, message: readText(err.message) || fallback };
  }

  // ApiError.response 就是业务响应本体，message 不在 data 下
  if (err.name === 'ApiError') {
    const apiMessage = readText(err.message) || readText(err.response?.message);
    return { unauthorized: false, message: apiMessage || fallback };
  }

  const data = err.response?.data;
  const body = data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined;
  const bodyMessage = readText(body?.message) || readText(body?.description) || readText(body?.detailsMessage);
  if (bodyMessage) return { unauthorized: false, message: bodyMessage };

  if (Number.isFinite(status) && status > 0) return { unauthorized: false, message: fallback };

  // 无响应：axios 传输层错误（断网、超时、跨域被拒）
  const code = readText(err.code);
  const isTransport = err.name === 'AxiosError' || code.startsWith('ERR_') || code.startsWith('ECONN');
  return { unauthorized: false, message: isTransport ? networkFallback : fallback };
}

/** 顶栏租户切换器的一个选项 */
export interface HeaderTenantOption {
  /** 租户编号，0=管理后台 */
  id: number;
  label: string;
}

/** 顶栏切换器所需的 /Auth/Info 字段 */
export interface HeaderTenantUser {
  enableTenant?: boolean;
  tenantId?: number;
  isSystemAdmin?: boolean;
  /** 后端只下发可切换的租户（GetSwitchable） */
  tenants?: { id: number; code?: string; name?: string }[];
}

/**
 * 顶栏租户切换器的选项与是否有可切换目标。
 *
 * 多租户开启就显示当前租户；选项始终带“管理后台”（0），所有已登录用户都可返回，
 * 与最新 Vue 皮肤及后端 SwitchTenant 权限保持一致。
 *
 * @param user /Auth/Info 的用户信息
 * @param adminLabel 管理后台选项的显示名
 */
export function buildHeaderTenantOptions(
  user: HeaderTenantUser | null | undefined,
  adminLabel: string,
): { options: HeaderTenantOption[]; hasTarget: boolean; visible: boolean } {
  if (!user?.enableTenant) return { options: [], hasTarget: false, visible: false };
  const options: HeaderTenantOption[] = (user.tenants ?? []).map((item) => ({
    id: item.id,
    label: item.name || item.code || `#${item.id}`,
  }));
  if (!options.some((item) => item.id === 0)) options.unshift({ id: 0, label: adminLabel });
  const currentId = Number(user.tenantId ?? 0) || 0;
  return { options, hasTarget: options.some((item) => item.id !== currentId), visible: true };
}
