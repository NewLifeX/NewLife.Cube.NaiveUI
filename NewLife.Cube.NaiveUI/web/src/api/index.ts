/**
 * API 客户端：统一接入语言头与租户头。
 *
 * 服务端按 Accept-Language 解析菜单、元数据与运行时消息语言；
 * 实体接口与服务接口共用同一份附加请求头。
 */
import { createCubeApi, type ResponseErrorInfo } from '@newlifex/cube';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';

const cubeApi = createCubeApi({
  baseURL: '',
  // 服务端按 Accept-Language 解析菜单/元数据/消息语言；X-Tenant 传递多租户编码
  additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
  // 非 401 的传输错误统一广播，由壳层按状态码提示（403/429/5xx/网络）
  onResponseError: (info: ResponseErrorInfo) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('cube:api-error', { detail: info }));
  },
});

/** 全局 API 实例（保持既有命名，便于两种导入方式） */
export const api = cubeApi;
export default cubeApi;
