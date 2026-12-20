import { describe, expect, it, vi } from 'vitest';
import { createMemoryTokenStorage, createTokenSessionState } from '@/utils/tokenRefreshState';
import {
  applySsoFragment,
  createAccessTokenStorage,
  parseSsoFragment,
  resolveLoginTokens,
  saveLoginSession,
} from '@/utils/token';
import {
  createTokenRefreshPolicy,
  fetchRefreshTransport,
  parseRefreshResponse,
  type RefreshTokenResponse,
} from '@/utils/tokenRefresh';

function createFakeManager() {
  let token: string | null = null;
  let expireIn: number | undefined;
  return {
    getToken: () => token,
    setToken: (value: string, expire?: number) => {
      token = value;
      expireIn = expire;
    },
    clearToken: () => {
      token = null;
    },
    getExpireIn: () => expireIn,
  };
}

function setupSession(remember = true, accessToken = 'old') {
  const state = createTokenSessionState(createMemoryTokenStorage());
  const manager = createFakeManager();
  saveLoginSession(
    manager,
    { accessToken, refreshToken: 'refresh', expireIn: 3600 },
    { remember, userName: 'tester' },
    state,
  );
  return { state, manager };
}

const validResponse = (data: Record<string, unknown> = { accessToken: 'new', refreshToken: 'next' }): RefreshTokenResponse => ({
  data: { code: 0, data },
  contentType: 'application/json; charset=utf-8',
});

describe('登录凭据保存', () => {
  it('记住登录时保存访问令牌、刷新令牌与续期资格', () => {
    const state = createTokenSessionState(createMemoryTokenStorage());
    const manager = createFakeManager();
    const before = state.getRefreshGeneration();
    const saved = saveLoginSession(
      manager,
      { accessToken: 'access', refreshToken: 'refresh-1', expireIn: 600 },
      { remember: true, userName: 'tester' },
      state,
    );

    expect(saved).toBe(true);
    expect(manager.getToken()).toBe('access');
    expect(manager.getExpireIn()).toBe(600);
    expect(state.getRefreshToken()).toBe('refresh-1');
    expect(state.getRefreshUserName()).toBe('tester');
    expect(state.getRememberLogin()).toBe(true);
    expect(state.isRefreshSessionEligible()).toBe(true);
    expect(state.getRefreshGeneration()).toBe(before + 1);
  });

  it('不记住时只写访问令牌，并撤销上一账号的刷新会话', () => {
    const { state, manager } = setupSession();
    const before = state.getRefreshGeneration();
    saveLoginSession(
      manager,
      { AccessToken: 'next-user', RefreshToken: 'second', ExpireIn: 60 },
      { remember: false, userName: 'other' },
      state,
    );

    expect(manager.getToken()).toBe('next-user');
    expect(manager.getExpireIn()).toBe(60);
    expect(state.getRememberLogin()).toBe(false);
    expect(state.getRefreshToken()).toBeNull();
    expect(state.getRefreshUserName()).toBeNull();
    expect(state.isRefreshSessionEligible()).toBe(false);
    expect(state.getRefreshGeneration()).toBeGreaterThan(before);
  });

  it('验证码与 MFA 响应字段兼容 camelCase / snake_case / PascalCase', () => {
    expect(resolveLoginTokens({ accessToken: 'a', refreshToken: 'r', expireIn: 1 })).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expireIn: 1,
    });
    expect(resolveLoginTokens({ access_token: 'a', refresh_token: 'r', expire_in: 2 })).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expireIn: 2,
    });
    expect(resolveLoginTokens({ AccessToken: 'a', RefreshToken: 'r', ExpireIn: 3 })).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expireIn: 3,
    });
    expect(resolveLoginTokens({ Token: 'a' })).toEqual({ accessToken: 'a', refreshToken: null });
  });

  it('取消记住立即撤销资格、用户名与刷新令牌，再次勾选也不会自动恢复', () => {
    const { state } = setupSession();
    const before = state.getRefreshGeneration();

    state.setRememberLogin(false);

    expect(state.getRememberLogin()).toBe(false);
    expect(state.isRefreshSessionEligible()).toBe(false);
    expect(state.getRefreshToken()).toBeNull();
    expect(state.getRefreshUserName()).toBeNull();
    expect(state.getRefreshGeneration()).toBeGreaterThan(before);

    state.setRememberLogin(true);
    expect(state.getRememberLogin()).toBe(true);
    expect(state.isRefreshSessionEligible()).toBe(false);
    expect(state.getRefreshToken()).toBeNull();
  });

  it('清访问令牌时同步撤销刷新会话', () => {
    const { state } = setupSession();
    const before = state.getRefreshGeneration();
    const storage = createAccessTokenStorage(state);

    storage.clearToken();

    expect(state.isRefreshSessionEligible()).toBe(false);
    expect(state.getRefreshToken()).toBeNull();
    expect(state.getRememberLogin()).toBe(true);
    expect(state.getRefreshGeneration()).toBeGreaterThan(before);
  });

  it('续期时写入新访问令牌不会撤销续期资格或推进会话代数', () => {
    const { state } = setupSession();
    const before = state.getRefreshGeneration();
    const storage = createAccessTokenStorage(state);

    storage.setToken('rotated', 7200);

    expect(state.getRefreshGeneration()).toBe(before);
    expect(state.isRefreshSessionEligible()).toBe(true);
    expect(state.getRefreshToken()).toBe('refresh');
  });
});

describe('SSO 回跳片段', () => {
  it.each([
    ['#token=sso-user&refresh_token=next-refresh&u=tester%2F2', 'sso-user', 'next-refresh', 'tester/2'],
    ['#/home#token=sso-user&refresh_token=next-refresh&u=tester%2F2', 'sso-user', 'next-refresh', 'tester/2'],
    ['#/home?token=sso-user&refresh_token=next-refresh&u=tester%2F2', 'sso-user', 'next-refresh', 'tester/2'],
  ])('解析 %s', (hash, token, refreshToken, userName) => {
    expect(parseSsoFragment(hash)).toEqual({ token, refreshToken, userName });
  });

  it('无令牌或非认证片段返回 null', () => {
    expect(parseSsoFragment('')).toBeNull();
    expect(parseSsoFragment('#/home')).toBeNull();
    expect(parseSsoFragment('#refresh_token=only')).toBeNull();
  });

  it('携带 refresh_token 与 u 的回跳保存访问令牌并授予续期资格，替换旧账号凭据', () => {
    const { state, manager } = setupSession();
    const before = state.getRefreshGeneration();

    const credentials = applySsoFragment(
      manager,
      '#/home#token=sso-user&refresh_token=next-refresh&u=tester%2F2',
      state,
    );

    expect(credentials).toEqual({ token: 'sso-user', refreshToken: 'next-refresh', userName: 'tester/2' });
    expect(manager.getToken()).toBe('sso-user');
    expect(state.getRefreshToken()).toBe('next-refresh');
    expect(state.getRefreshUserName()).toBe('tester/2');
    expect(state.getRememberLogin()).toBe(true);
    expect(state.isRefreshSessionEligible()).toBe(true);
    expect(state.getRefreshGeneration()).toBeGreaterThan(before);

    const policy = createTokenRefreshPolicy({ state, getTokenManager: () => manager });
    expect(policy.isEnabled()).toBe(true);
  });

  it('只带访问令牌的回跳撤销旧刷新会话，不沿用上一账号的刷新令牌', () => {
    const { state, manager } = setupSession();
    const before = state.getRefreshGeneration();

    applySsoFragment(manager, '#token=only-access', state);

    expect(manager.getToken()).toBe('only-access');
    expect(state.getRefreshToken()).toBeNull();
    expect(state.getRefreshUserName()).toBeNull();
    expect(state.isRefreshSessionEligible()).toBe(false);
    expect(state.getRefreshGeneration()).toBeGreaterThan(before);
    expect(createTokenRefreshPolicy({ state, getTokenManager: () => manager }).isEnabled()).toBe(false);
  });
});

describe('令牌续期策略', () => {
  it('默认关闭资格：缺刷新令牌、用户名或取消记住时不可续期', () => {
    const state = createTokenSessionState(createMemoryTokenStorage());
    const manager = createFakeManager();
    const policy = createTokenRefreshPolicy({ state, getTokenManager: () => manager });
    expect(policy.isEnabled()).toBe(false);

    state.rememberLoginSession(true, 'tester');
    expect(policy.isEnabled()).toBe(false);

    state.setRefreshToken('refresh');
    expect(policy.isEnabled()).toBe(true);

    state.setRememberLogin(false);
    expect(policy.isEnabled()).toBe(false);
  });

  it('独立请求保留代理路径、请求头并轮换令牌，会话代数不变', async () => {
    const { state, manager } = setupSession();
    const transport = vi.fn(async () => validResponse({ accessToken: 'new', refreshToken: 'next', expireIn: 7200 }));
    const policy = createTokenRefreshPolicy({
      state,
      getTokenManager: () => manager,
      baseURL: '/proxy/api',
      timeout: 1234,
      getHeaders: () => ({ 'Accept-Language': 'zh-CN', 'X-Tenant': 'demo' }),
      transport,
    });
    const sessionKey = policy.getSessionKey!();

    await policy.refresh();

    expect(transport).toHaveBeenCalledWith({
      url: '/proxy/Auth/Refresh',
      body: { refreshToken: 'refresh', userName: 'tester' },
      timeout: 1234,
      withCredentials: true,
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': 'zh-CN',
        'X-Tenant': 'demo',
      },
    });
    expect(manager.getToken()).toBe('new');
    expect(manager.getExpireIn()).toBe(7200);
    expect(state.getRefreshToken()).toBe('next');
    expect(policy.isEnabled()).toBe(true);
    expect(policy.getSessionKey!()).toBe(sessionKey);
  });

  it('兼容旧字段名，响应省略新 refresh 时保留原刷新令牌', async () => {
    const { state, manager } = setupSession();
    const policy = createTokenRefreshPolicy({
      state,
      getTokenManager: () => manager,
      transport: async () => validResponse({ access_token: 'snake', Token: 'ignored' }),
    });

    await policy.refresh();

    expect(manager.getToken()).toBe('snake');
    expect(state.getRefreshToken()).toBe('refresh');
    expect(policy.isEnabled()).toBe(true);
  });

  it.each([
    ['缺少令牌', validResponse({})],
    ['业务码非 0', { data: { code: 401, data: { accessToken: 'bad' } }, contentType: 'application/json' }],
    ['非 JSON 响应', { data: { code: 0, data: { accessToken: 'bad' } }, contentType: 'text/html' }],
  ])('拒绝无效响应（%s）且不覆盖令牌', async (_name, response) => {
    const { state, manager } = setupSession();
    const policy = createTokenRefreshPolicy({
      state,
      getTokenManager: () => manager,
      transport: async () => response,
    });

    await expect(policy.refresh()).rejects.toThrow('Invalid refresh response');
    expect(manager.getToken()).toBe('old');
    expect(state.getRefreshToken()).toBe('refresh');
    expect(state.isRefreshSessionEligible()).toBe(true);
  });

  it('会话不存在时拒绝刷新请求', async () => {
    const state = createTokenSessionState(createMemoryTokenStorage());
    const manager = createFakeManager();
    const transport = vi.fn(async () => validResponse());
    const policy = createTokenRefreshPolicy({ state, getTokenManager: () => manager, transport });

    await expect(policy.refresh()).rejects.toThrow('Refresh session unavailable');
    expect(transport).not.toHaveBeenCalled();
  });

  it('取消记住后迟到响应不会复活旧登录', async () => {
    const { state, manager } = setupSession();
    let resolveResponse!: (value: RefreshTokenResponse) => void;
    const pending = new Promise<RefreshTokenResponse>((resolve) => {
      resolveResponse = resolve;
    });
    const policy = createTokenRefreshPolicy({
      state,
      getTokenManager: () => manager,
      transport: () => pending,
    });

    const refreshing = policy.refresh();
    state.setRememberLogin(false);
    resolveResponse(validResponse({ accessToken: 'late', refreshToken: 'late-refresh' }));

    await expect(refreshing).rejects.toThrow('Refresh session changed');
    expect(manager.getToken()).toBe('old');
    expect(state.getRefreshToken()).toBeNull();
    expect(state.isRefreshSessionEligible()).toBe(false);
  });

  it('换用户重新登录后迟到响应不会覆盖新会话', async () => {
    const { state, manager } = setupSession();
    let resolveResponse!: (value: RefreshTokenResponse) => void;
    const pending = new Promise<RefreshTokenResponse>((resolve) => {
      resolveResponse = resolve;
    });
    const policy = createTokenRefreshPolicy({
      state,
      getTokenManager: () => manager,
      transport: () => pending,
    });

    const refreshing = policy.refresh();
    saveLoginSession(
      manager,
      { accessToken: 'other-user', refreshToken: 'other-refresh' },
      { remember: true, userName: 'other' },
      state,
    );
    resolveResponse(validResponse({ accessToken: 'late', refreshToken: 'late-refresh' }));

    await expect(refreshing).rejects.toThrow('Refresh session changed');
    expect(manager.getToken()).toBe('other-user');
    expect(state.getRefreshToken()).toBe('other-refresh');
    expect(state.getRefreshUserName()).toBe('other');
  });

  it('解析响应兼容 expireIn 等字段并忽略非数字有效期', () => {
    expect(parseRefreshResponse(validResponse({ access_token: 'a', ExpireIn: '60' }))).toEqual({
      accessToken: 'a',
    });
    expect(parseRefreshResponse(validResponse({ accessToken: 'a', refresh_token: 'r', expire_in: 30 }))).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expireIn: 30,
    });
  });
});

describe('默认 fetch 传输', () => {
  it('发送 JSON、携带 Cookie 并解析响应', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null) },
      json: async () => ({ code: 0, data: { accessToken: 'fresh' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const response = await fetchRefreshTransport({
        url: '/Auth/Refresh',
        body: { refreshToken: 'refresh', userName: 'tester' },
        timeout: 5000,
        withCredentials: true,
        headers: { 'Content-Type': 'application/json', 'X-Tenant': 'demo' },
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, Record<string, unknown>];
      expect(url).toBe('/Auth/Refresh');
      expect(init).toMatchObject({
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Tenant': 'demo' },
        body: JSON.stringify({ refreshToken: 'refresh', userName: 'tester' }),
      });
      expect(response).toEqual({
        data: { code: 0, data: { accessToken: 'fresh' } },
        contentType: 'application/json; charset=utf-8',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('HTTP 非成功状态拒绝，不把错误页当作刷新结果', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        headers: { get: () => 'application/json' },
        json: async () => ({ code: 0, data: { accessToken: 'unexpected' } }),
      })),
    );
    try {
      await expect(
        fetchRefreshTransport({
          url: '/Auth/Refresh',
          body: { refreshToken: 'refresh', userName: 'tester' },
          timeout: 1000,
          withCredentials: true,
          headers: {},
        }),
      ).rejects.toThrow('Invalid refresh response');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
