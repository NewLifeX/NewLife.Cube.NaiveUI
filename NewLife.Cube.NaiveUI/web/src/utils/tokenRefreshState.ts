/**
 * 令牌续期状态。
 *
 * “记住登录”偏好可以跨会话保留；本次会话的续期资格只由成功登录授予，
 * 清令牌、取消记住或刷新失败时立即撤销，并推进代数阻止迟到的刷新结果复活旧会话。
 */

/** 续期状态使用的存储子集（浏览器 localStorage 或测试用内存实现） */
export interface TokenRefreshStorage {
  /** 读取键值 */
  getItem(key: string): string | null;
  /** 写入键值 */
  setItem(key: string, value: string): void;
  /** 删除键值 */
  removeItem(key: string): void;
}

/** 续期状态存储键（与 Vue 皮肤口径一致，便于排查和多皮肤互认） */
export const TOKEN_REFRESH_STORAGE_KEYS = {
  /** 是否记住登录偏好 */
  remember: 'cube.rememberLogin',
  /** 本次登录是否具备续期资格 */
  eligible: 'cube.tokenRefreshEligible',
  /** 刷新令牌归属用户名 */
  user: 'cube.tokenRefreshUser',
  /** 刷新令牌 */
  refreshToken: 'refresh_token',
} as const;

/** 单个会话状态控制器 */
export interface TokenSessionState {
  /** 是否勾选记住登录 */
  getRememberLogin(): boolean;
  /** 保存记住登录偏好；false 时立即撤销续期会话 */
  setRememberLogin(remember: boolean): void;
  /** 撤销续期资格、用户名与刷新令牌，并推进会话代数 */
  revokeRefreshSession(): void;
  /** 成功登录后按“记住登录”授予续期资格 */
  rememberLoginSession(remember: boolean, userName?: string): void;
  /** 刷新令牌归属用户名 */
  getRefreshUserName(): string | null;
  /** 当前会话是否具备续期资格 */
  isRefreshSessionEligible(): boolean;
  /** 会话代数；退出、重新登录或取消记住后变化 */
  getRefreshGeneration(): number;
  /** 读取刷新令牌 */
  getRefreshToken(): string | null;
  /** 写入刷新令牌（刷新换发时使用，不改变会话代数） */
  setRefreshToken(token: string): void;
  /** 移除刷新令牌 */
  removeRefreshToken(): void;
}

/** 创建内存存储（无 localStorage 的环境或单测使用） */
export function createMemoryTokenStorage(): TokenRefreshStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

/**
 * 创建令牌续期状态控制器。
 *
 * @param storage 存储实现；浏览器环境传 localStorage，测试可传内存实现
 */
export function createTokenSessionState(storage: TokenRefreshStorage): TokenSessionState {
  let generation = 0;

  const getRememberLogin = (): boolean => storage.getItem(TOKEN_REFRESH_STORAGE_KEYS.remember) === 'true';

  const revokeRefreshSession = (): void => {
    generation += 1;
    storage.removeItem(TOKEN_REFRESH_STORAGE_KEYS.eligible);
    storage.removeItem(TOKEN_REFRESH_STORAGE_KEYS.user);
    storage.removeItem(TOKEN_REFRESH_STORAGE_KEYS.refreshToken);
  };

  const setRememberLogin = (remember: boolean): void => {
    storage.setItem(TOKEN_REFRESH_STORAGE_KEYS.remember, String(remember));
    if (!remember) revokeRefreshSession();
  };

  const rememberLoginSession = (remember: boolean, userName?: string): void => {
    setRememberLogin(remember);
    if (!remember) return;
    storage.setItem(TOKEN_REFRESH_STORAGE_KEYS.eligible, 'true');
    if (userName) storage.setItem(TOKEN_REFRESH_STORAGE_KEYS.user, userName);
    else storage.removeItem(TOKEN_REFRESH_STORAGE_KEYS.user);
  };

  return {
    getRememberLogin,
    setRememberLogin,
    revokeRefreshSession,
    rememberLoginSession,
    getRefreshUserName: () => storage.getItem(TOKEN_REFRESH_STORAGE_KEYS.user),
    isRefreshSessionEligible: () =>
      getRememberLogin() && storage.getItem(TOKEN_REFRESH_STORAGE_KEYS.eligible) === 'true',
    getRefreshGeneration: () => generation,
    getRefreshToken: () => storage.getItem(TOKEN_REFRESH_STORAGE_KEYS.refreshToken),
    setRefreshToken: (token: string) => {
      storage.setItem(TOKEN_REFRESH_STORAGE_KEYS.refreshToken, token);
    },
    removeRefreshToken: () => {
      storage.removeItem(TOKEN_REFRESH_STORAGE_KEYS.refreshToken);
    },
  };
}

function createDefaultStorage(): TokenRefreshStorage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* 隐私模式 / 无浏览器环境：退回内存存储 */
  }
  return createMemoryTokenStorage();
}

/** 应用全局唯一的续期状态（跨标签页共享 localStorage） */
export const defaultTokenSession = createTokenSessionState(createDefaultStorage());
