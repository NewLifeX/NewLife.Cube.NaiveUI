/**
 * 登录凭据持久化与 SSO 回跳解析。
 *
 * 访问令牌仍由共享包的 TokenManager 写入 Cookie（保持原有登录态兼容）；
 * 刷新令牌与续期资格由 tokenRefreshState 管理，仅在“记住登录”或后端明确下发时授予。
 */
import type { TokenStorage } from '@newlifex/cube';
import { defaultTokenSession, type TokenSessionState } from './tokenRefreshState';

/** 访问令牌 Cookie 名（与共享包 TokenManager 默认值一致） */
export const ACCESS_TOKEN_KEY = 'token';

/** 登录响应中可能出现的令牌字段（camelCase / snake_case / PascalCase） */
export interface LoginTokenSnapshot {
  /** 访问令牌；缺失为空串 */
  accessToken: string;
  /** 刷新令牌；缺失为 null */
  refreshToken: string | null;
  /** 有效期（秒） */
  expireIn?: number;
}

/** 能写入访问令牌的最小接口（TokenManager 满足） */
export interface AccessTokenWriter {
  /** 写入访问令牌 */
  setToken(token: string, expireIn?: number): void;
}

/** 保存一次成功登录所需的信息 */
export interface SaveLoginSessionOptions {
  /** 是否具备续期资格（记住登录或后端明确下发的可续期会话） */
  remember?: boolean;
  /** 刷新令牌归属用户名（刷新接口会同时核对用户名） */
  userName?: string | null;
}

/** SSO 回跳片段中的登录凭据 */
export interface SsoFragmentCredentials {
  /** 访问令牌 */
  token: string;
  /** 刷新令牌 */
  refreshToken: string | null;
  /** 刷新令牌归属用户名 */
  userName: string | null;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * 从登录/注册/MFA/刷新响应中提取令牌字段。
 *
 * 共享包只对部分路径做 camelCase 归一化，这里统一兼容三种命名口径，避免 MFA 等接口漏存刷新令牌。
 *
 * @param data 登录响应的 data 部分
 */
export function resolveLoginTokens(data: unknown): LoginTokenSnapshot {
  const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const accessToken = toText(record.accessToken ?? record.access_token ?? record.AccessToken ?? record.Token ?? record.token);
  const refreshToken = toText(record.refreshToken ?? record.refresh_token ?? record.RefreshToken);
  const expireRaw = record.expireIn ?? record.expire_in ?? record.ExpireIn;
  const expireIn = typeof expireRaw === 'number' && Number.isFinite(expireRaw) ? expireRaw : undefined;
  return {
    accessToken,
    refreshToken: refreshToken || null,
    ...(expireIn !== undefined ? { expireIn } : {}),
  };
}

/**
 * 创建访问令牌 Cookie 存储。
 *
 * 共享请求层只调用 TokenStorage.clearToken 清除访问令牌，这里同时撤销刷新会话，
 * 确保登出、注销、刷新失败与 401 会话失效都会让刷新令牌立即失效。
 *
 * @param state 续期状态控制器
 */
export function createAccessTokenStorage(state: TokenSessionState = defaultTokenSession): TokenStorage {
  return {
    getToken(): string | null {
      if (typeof document === 'undefined') return null;
      try {
        const match = document.cookie.match(/(?:^|;\s*)token=([^;]*)/);
        if (!match) return null;
        try {
          return decodeURIComponent(match[1]);
        } catch {
          return match[1];
        }
      } catch {
        return null;
      }
    },
    setToken(token: string, expireIn?: number): void {
      if (typeof document === 'undefined') return;
      const exp = expireIn && expireIn > 0 ? `; max-age=${expireIn}` : '';
      document.cookie = `${ACCESS_TOKEN_KEY}=${encodeURIComponent(token)}; path=/; SameSite=Lax${exp}`;
    },
    clearToken(): void {
      state.revokeRefreshSession();
      if (typeof document === 'undefined') return;
      document.cookie = `${ACCESS_TOKEN_KEY}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    },
  };
}

/**
 * 保存一次成功登录：先撤销旧会话，再写入访问令牌；只有可续期会话才保存刷新令牌与资格。
 *
 * @param tokenManager 访问令牌管理器（需支持 setToken）
 * @param data 登录/注册/MFA 响应的 data 部分
 * @param options 续期资格与用户名
 * @param state 续期状态控制器
 * @returns 是否成功写入访问令牌
 */
export function saveLoginSession(
  tokenManager: AccessTokenWriter,
  data: unknown,
  options: SaveLoginSessionOptions = {},
  state: TokenSessionState = defaultTokenSession,
): boolean {
  const tokens = resolveLoginTokens(data);
  if (!tokens.accessToken) return false;

  const remember = options.remember === true;
  const userName = options.userName?.trim() || undefined;
  if (remember) state.revokeRefreshSession();
  else state.setRememberLogin(false);

  tokenManager.setToken(tokens.accessToken, tokens.expireIn);

  if (remember && tokens.refreshToken) {
    state.setRefreshToken(tokens.refreshToken);
    state.rememberLoginSession(true, userName);
  }
  return true;
}

/**
 * 解析 SSO 回跳 hash 中的登录凭据。
 *
 * 后端协议：`#token=xxx&refresh_token=yyy&u=用户名`，也兼容路由片段后的
 * `#/home#token=...` 与 `#/home?token=...`。只在 hash 中读取，参数不会提交到服务端。
 *
 * @param hash 地址片段（含 #）
 */
export function parseSsoFragment(hash: string | null | undefined): SsoFragmentCredentials | null {
  if (!hash) return null;
  const fragment = hash.slice(hash.lastIndexOf('#') + 1);
  if (!fragment) return null;
  const query = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
  const params = new URLSearchParams(query);
  const token = params.get('token');
  if (!token) return null;
  return {
    token,
    refreshToken: params.get('refresh_token') || null,
    userName: params.get('u') || null,
  };
}

/**
 * 应用 SSO 回跳片段：保存访问令牌；同时带 refresh_token 与 u 时授予续期资格并记住登录。
 *
 * 只带访问令牌的回跳会撤销旧刷新会话，避免沿用上一账号的刷新凭据。
 *
 * @param tokenManager 访问令牌写入器
 * @param hash 地址片段，缺省取当前 window.location.hash
 * @param state 续期状态控制器
 * @returns 解析到的凭据；未找到访问令牌返回 null
 */
export function applySsoFragment(
  tokenManager: AccessTokenWriter,
  hash: string | undefined = typeof window !== 'undefined' ? window.location.hash : '',
  state: TokenSessionState = defaultTokenSession,
): SsoFragmentCredentials | null {
  const credentials = parseSsoFragment(hash);
  if (!credentials) return null;
  const remember = !!(credentials.refreshToken && credentials.userName);
  saveLoginSession(
    tokenManager,
    {
      accessToken: credentials.token,
      refreshToken: remember ? credentials.refreshToken : undefined,
    },
    { remember, userName: credentials.userName ?? undefined },
    state,
  );
  return credentials;
}
