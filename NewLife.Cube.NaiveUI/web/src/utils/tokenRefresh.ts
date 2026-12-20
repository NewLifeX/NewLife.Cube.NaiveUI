/**
 * 访问令牌自动续期策略。
 *
 * 401 时由共享请求层调用 refresh()，换发后重试原请求。刷新请求使用独立的 fetch，
 * 不经过带 tokenRefresh 的请求实例，避免刷新失败再次递归触发刷新；同时保留代理路径、
 * 语言/租户请求头与同源/跨源 Cookie 口径。退出、换用户或取消记住后，迟到响应不能复活会话。
 */
import type { TokenRefreshOptions } from '@newlifex/cube';
import { defaultTokenSession, type TokenSessionState } from './tokenRefreshState';

/** 默认刷新请求超时（毫秒） */
export const DEFAULT_REFRESH_TIMEOUT = 10000;

/** 刷新策略需要的令牌管理器子集 */
export interface TokenManagerLike {
  /** 当前访问令牌 */
  getToken(): string | null;
  /** 更新访问令牌（供持久化存储设置过期时间） */
  setToken(token: string, expireIn?: number): void;
}

/** 独立刷新请求的响应（contentType 用于拒绝 HTML 登录页等非 JSON 响应） */
export interface RefreshTokenResponse {
  /** 解析后的 JSON 响应体 */
  data: unknown;
  /** 响应 Content-Type */
  contentType: string;
}

/** 独立刷新请求参数 */
export interface RefreshTokenRequest {
  /** 完整刷新地址 */
  url: string;
  /** 请求体（后端刷新接口同时核对 refreshToken 与 userName） */
  body: { refreshToken: string; userName: string };
  /** 超时毫秒数 */
  timeout: number;
  /** 是否携带跨域 Cookie */
  withCredentials: boolean;
  /** 请求头（含 Content-Type 与语言/租户头） */
  headers: Record<string, string>;
}

/** 可注入的刷新传输实现（默认 fetch，单测可替换） */
export type RefreshTokenTransport = (request: RefreshTokenRequest) => Promise<RefreshTokenResponse>;

/** createTokenRefreshPolicy 的依赖 */
export interface TokenRefreshPolicyOptions {
  /** 延迟获取共享 API 的 TokenManager（创建 API 时尚未返回实例） */
  getTokenManager: () => TokenManagerLike;
  /** 实体 API 基础地址（可含 /api 或反向代理前缀），默认同源 '' */
  baseURL?: string;
  /** 附加请求头（与普通请求的 languageHeaders + tenantHeaders 保持一致） */
  getHeaders?: () => Record<string, string>;
  /** 刷新超时毫秒数，默认 10000 */
  timeout?: number;
  /** 传输实现，默认 fetchRefreshTransport */
  transport?: RefreshTokenTransport;
  /** 续期状态控制器，默认应用全局状态 */
  state?: TokenSessionState;
}

interface ParsedRefreshResult {
  /** 新的访问令牌 */
  accessToken: string;
  /** 轮换后的刷新令牌；后端省略时保留原值 */
  refreshToken?: string;
  /** 访问令牌有效期（秒） */
  expireIn?: number;
}

/**
 * 校验并解析刷新响应。
 *
 * 仅接受 JSON、code === 0 且 accessToken 非空的响应；兼容旧字段名，新刷新令牌缺失时保留旧值。
 *
 * @param response 独立刷新请求的响应
 * @throws 响应无效时抛出 Invalid refresh response
 */
export function parseRefreshResponse(response: RefreshTokenResponse): ParsedRefreshResult {
  const contentType = String(response?.contentType ?? '').toLowerCase();
  const body = (response?.data ?? null) as { code?: unknown; data?: Record<string, unknown> | null } | null;
  const data = body?.data;
  const token = data?.accessToken ?? data?.access_token ?? data?.AccessToken ?? data?.Token ?? data?.token;
  const nextRefresh = data?.refreshToken ?? data?.refresh_token ?? data?.RefreshToken;
  const expireRaw = data?.expireIn ?? data?.expire_in ?? data?.ExpireIn;
  if (!contentType.includes('json') || body?.code !== 0 || typeof token !== 'string' || !token) {
    throw new Error('Invalid refresh response');
  }
  const parsed: ParsedRefreshResult = { accessToken: token };
  if (typeof nextRefresh === 'string' && nextRefresh) parsed.refreshToken = nextRefresh;
  if (typeof expireRaw === 'number' && Number.isFinite(expireRaw)) parsed.expireIn = expireRaw;
  return parsed;
}

/** 默认传输：用 fetch 发送独立刷新请求，不携带 Authorization，也不进入共享请求层重试链 */
export const fetchRefreshTransport: RefreshTokenTransport = async (request) => {
  if (typeof fetch !== 'function') throw new Error('Refresh transport unavailable');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), request.timeout) : null;
  try {
    const response = await fetch(request.url, {
      method: 'POST',
      credentials: request.withCredentials ? 'include' : 'same-origin',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller?.signal,
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) throw new Error('Invalid refresh response');
    let data: unknown = null;
    if (contentType.toLowerCase().includes('json')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }
    return { data, contentType };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
};

/**
 * 创建共享请求层的可选续期策略。
 *
 * @param options 传输、地址、请求头、状态等依赖
 */
export function createTokenRefreshPolicy(options: TokenRefreshPolicyOptions): TokenRefreshOptions {
  const state = options.state ?? defaultTokenSession;
  const transport = options.transport ?? fetchRefreshTransport;
  const base = (options.baseURL ?? '').replace(/\/+$/, '').replace(/\/api$/i, '');
  const timeout = options.timeout && options.timeout > 0 ? options.timeout : DEFAULT_REFRESH_TIMEOUT;

  return {
    isEnabled: () =>
      state.isRefreshSessionEligible() && !!state.getRefreshToken() && !!state.getRefreshUserName(),
    getSessionKey: () => state.getRefreshGeneration(),
    async refresh(): Promise<void> {
      const generation = state.getRefreshGeneration();
      const refreshToken = state.getRefreshToken();
      const userName = state.getRefreshUserName();
      const tokenManager = options.getTokenManager();
      const previousToken = tokenManager.getToken();
      if (!refreshToken || !userName || !state.isRefreshSessionEligible()) {
        throw new Error('Refresh session unavailable');
      }

      const extraHeaders = options.getHeaders?.() ?? {};
      const response = await transport({
        url: `${base}/Auth/Refresh`,
        body: { refreshToken, userName },
        timeout,
        withCredentials: true,
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
      });
      const parsed = parseRefreshResponse(response);

      // 退出、换用户、取消记住或重新登录后，迟到的刷新结果不能覆盖/复活当前会话。
      if (
        generation !== state.getRefreshGeneration() ||
        previousToken !== tokenManager.getToken() ||
        refreshToken !== state.getRefreshToken() ||
        !state.isRefreshSessionEligible()
      ) {
        throw new Error('Refresh session changed');
      }

      // 当前仍是同一会话：只更新访问令牌与轮换后的刷新令牌，不改变会话代数。
      tokenManager.setToken(parsed.accessToken, parsed.expireIn);
      if (parsed.refreshToken) state.setRefreshToken(parsed.refreshToken);
    },
  };
}
