/**
 * API 客户端：统一接入语言头、租户头与访问令牌续期。
 *
 * 服务端按 Accept-Language 解析菜单、元数据与运行时消息语言；
 * 实体接口与服务接口共用同一份附加请求头。访问令牌存 Cookie，续期资格与刷新令牌由
 * tokenRefresh 策略管理；清令牌时同时撤销刷新会话。
 */
import { createCubeApi, type CubeApi, type ResponseErrorInfo } from '@newlifex/cube';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';
import { createAccessTokenStorage } from '@/utils/token';
import { createTokenRefreshPolicy } from '@/utils/tokenRefresh';

// 服务端按 Accept-Language 解析菜单/元数据/消息语言；X-Tenant 传递多租户编码
const requestHeaders = () => ({ ...languageHeaders(), ...tenantHeaders() });
// 同源部署（开发环境由 Vite 代理 /api 与 /Auth）；续期请求必须与普通请求使用同一基础地址
const API_BASE_URL = '';

const cubeApi: CubeApi = createCubeApi({
  baseURL: API_BASE_URL,
  tokenStorage: createAccessTokenStorage(),
  tokenRefresh: createTokenRefreshPolicy({
    baseURL: API_BASE_URL,
    getHeaders: requestHeaders,
    getTokenManager: () => cubeApi.tokenManager,
  }),
  additionalRequestHeaders: requestHeaders,
  // 非 401 的传输错误统一广播，由壳层按状态码提示（403/429/5xx/网络）
  onResponseError: (info: ResponseErrorInfo) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('cube:api-error', { detail: info }));
  },
});

/** 全局 API 实例（保持既有命名，便于两种导入方式） */
export const api = cubeApi;
export default cubeApi;
