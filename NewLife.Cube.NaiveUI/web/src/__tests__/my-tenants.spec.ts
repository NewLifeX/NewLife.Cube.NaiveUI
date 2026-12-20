import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertSwitchSucceeded,
  buildHeaderTenantOptions,
  buildSwitchTenantRequest,
  canSwitchTenant,
  describeTenantFailure,
  disableReasonKey,
  formatJoinTime,
  InvalidTenantResponseError,
  isCurrentTenant,
  membershipStatusKey,
  parseTenantsResponse,
  resolveCurrentTenant,
  showReturnToConsole,
  tenantName,
} from '@/utils/myTenants';
import { hasMessage, messageKeys, setLanguage, t } from '@/utils/i18n';

const hoisted = vi.hoisted(() => ({
  clients: [] as { options: { additionalRequestHeaders?: () => Record<string, string> } }[],
  calls: [] as { clientIndex: number; config: Record<string, unknown> }[],
  clearPageMetaCache: vi.fn(),
  tokenManager: { getToken: () => 'tok' },
  respond: ((): unknown => ({ code: 0, data: true })) as (config: Record<string, unknown>) => unknown,
}));

vi.mock('@newlifex/cube', () => ({
  createApiClient: (options: { additionalRequestHeaders?: () => Record<string, string> }) => {
    hoisted.clients.push({ options });
    return { index: hoisted.clients.length - 1 };
  },
  createRequest: (client: { index: number }) => (config: Record<string, unknown>) => {
    hoisted.calls.push({ clientIndex: client.index, config });
    return Promise.resolve(hoisted.respond(config));
  },
  clearPageMetaCache: hoisted.clearPageMetaCache,
}));
vi.mock('@/api', () => ({ default: { tokenManager: hoisted.tokenManager } }));

function installStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  return store;
}

const raw = (over: Record<string, unknown> = {}) => ({
  tenantId: 5,
  code: 'acme',
  name: 'Acme',
  enable: true,
  tenantEnable: true,
  roleNames: '管理员',
  joinTime: '2026-01-02T03:04:05',
  isCurrent: false,
  canSwitch: true,
  ...over,
});

// 测试辅助：经严格解析得到归一结果
const wrap = (data: unknown) => ({ code: 0, data });
const base = (over: Record<string, unknown> = {}) => ({ enableTenant: true, currentTenantId: 0, isSystemAdmin: false, items: [], ...over });
const normalizeTenantResult = (data: Record<string, unknown>) => parseTenantsResponse(wrap(base(data)));
const normalizeMembership = (item: Record<string, unknown>) => normalizeTenantResult({ items: [item] }).items[0];

describe('我的租户解析', () => {
  it('兼容 PascalCase 字段，空成员关系与未开启多租户是合法结果', () => {
    expect(normalizeTenantResult({ enableTenant: false, isSystemAdmin: true })).toEqual({ enableTenant: false, currentTenantId: 0, isSystemAdmin: true, items: [] });
    const item = normalizeMembership({ TenantId: 7, Name: 'N', Enable: true, TenantEnable: false, CanSwitch: false });
    expect(item).toMatchObject({ tenantId: 7, name: 'N', enable: true, tenantEnable: false, canSwitch: false, isCurrent: false });
  });

  it('全部成员关系不截断（超过 10 条）', () => {
    const items = Array.from({ length: 13 }, (_, i) => raw({ tenantId: i + 1 }));
    const result = normalizeTenantResult({ currentTenantId: 3, items });
    expect(result.items).toHaveLength(13);
    expect(result.currentTenantId).toBe(3);
  });

  it('租户显示名依次回退编码与编号', () => {
    expect(tenantName(normalizeMembership(raw())!)).toBe('Acme');
    expect(tenantName(normalizeMembership(raw({ name: '' }))!)).toBe('acme');
    expect(tenantName(normalizeMembership(raw({ name: '', code: '' }))!)).toBe('#5');
  });

  it('加入时间占位值显示为 -', () => {
    expect(formatJoinTime('0001-01-01T00:00:00')).toBe('-');
    expect(formatJoinTime('')).toBe('-');
    expect(formatJoinTime('2026-01-02T03:04:05.123')).toBe('2026-01-02 03:04:05');
  });
});

describe('可切换与状态判定', () => {
  it('canSwitch 以后端为准且排除当前租户', () => {
    expect(canSwitchTenant(normalizeMembership(raw())!)).toBe(true);
    expect(canSwitchTenant(normalizeMembership(raw({ canSwitch: false }))!)).toBe(false);
    expect(canSwitchTenant(normalizeMembership(raw({ isCurrent: true }))!)).toBe(false);
    expect(canSwitchTenant(normalizeMembership(raw())!, 5)).toBe(false);
  });

  it('系统管理员的停用成员关系只要后端下发 canSwitch 就可切换', () => {
    const item = normalizeMembership(raw({ enable: false, canSwitch: true }))!;
    expect(canSwitchTenant(item, 0)).toBe(true);
    expect(membershipStatusKey(item)).toBe('tenant.statusMemberDisabled');
  });

  it('租户停用优先于成员关系停用，启用时无停用原因', () => {
    const both = normalizeMembership(raw({ enable: false, tenantEnable: false }))!;
    expect(membershipStatusKey(both)).toBe('tenant.statusTenantDisabled');
    expect(disableReasonKey(both)).toBe('tenant.reasonTenantDisabled');
    expect(disableReasonKey(normalizeMembership(raw({ enable: false }))!)).toBe('tenant.reasonMemberDisabled');
    expect(disableReasonKey(normalizeMembership(raw())!)).toBe('');
  });

  it('当前租户判定：显式标记优先，其次比较编号', () => {
    expect(isCurrentTenant(normalizeMembership(raw({ isCurrent: true }))!, 0)).toBe(true);
    expect(isCurrentTenant(normalizeMembership(raw())!, 5)).toBe(true);
    expect(isCurrentTenant(normalizeMembership(raw())!, 0)).toBe(false);
  });

  it('仅系统管理员在租户内时显示返回管理后台', () => {
    const base = { enableTenant: true, currentTenantId: 5, isSystemAdmin: true, items: [] };
    expect(showReturnToConsole(base)).toBe(true);
    expect(showReturnToConsole({ ...base, currentTenantId: 0 })).toBe(false);
    expect(showReturnToConsole({ ...base, isSystemAdmin: false })).toBe(false);
    expect(showReturnToConsole({ ...base, enableTenant: false })).toBe(false);
    expect(showReturnToConsole(null)).toBe(false);
  });
});

describe('当前租户解析', () => {
  it('管理后台（0）标记为 isAdminConsole', () => {
    const result = normalizeTenantResult({ enableTenant: true, currentTenantId: 0, isSystemAdmin: true, items: [raw()] });
    expect(resolveCurrentTenant(result)).toEqual({ isAdminConsole: true, name: '', code: '' });
  });

  it('管理员进入非成员租户时回退 /Auth/Info 的 tenantName', () => {
    const result = normalizeTenantResult({ enableTenant: true, currentTenantId: 99, isSystemAdmin: true, items: [raw()] });
    const view = resolveCurrentTenant(result, { tenantId: 99, tenantName: '外部租户', tenantCode: 'ext' });
    expect(view).toEqual({ isAdminConsole: false, name: '外部租户', code: 'ext' });
    expect(resolveCurrentTenant(result, { tenantId: 7, tenantName: '别人' }).name).toBe('#99');
  });

  it('成员关系命中时使用成员关系名称', () => {
    const result = normalizeTenantResult({ enableTenant: true, currentTenantId: 5, items: [raw({ isCurrent: true })] });
    expect(resolveCurrentTenant(result, { tenantId: 5, tenantName: '旧名' })).toEqual({ isAdminConsole: false, name: 'Acme', code: 'acme' });
  });
});

describe('响应形态校验', () => {
  const ok = (data: unknown) => ({ code: 0, data });

  it('GET /Auth/Tenants 的无效响应一律抛错，不能当作未开启多租户或没有租户', () => {
    const invalid: unknown[] = [
      undefined,
      null,
      '',
      '<html><body>502 Bad Gateway</body></html>',
      {},
      { code: 0 },
      { code: 0, data: null },
      { code: 0, data: [] },
      { code: 0, data: {} },
      ok({ enableTenant: true }),
      ok({ enableTenant: true, items: null }),
      ok({ enableTenant: true, items: {} }),
      ok({ items: [] }),
      ok({ enableTenant: 'yes', items: [] }),
      { code: 1, message: 'bad', data: { enableTenant: true, items: [] } },
      { data: { enableTenant: true, items: [] } },
      // 必需字段缺失：不能默认为 0/false，否则租户内管理员会被显示成在管理后台
      ok({ enableTenant: true, isSystemAdmin: true, items: [] }),
      ok({ enableTenant: true, currentTenantId: 5, items: [] }),
      ok({ enableTenant: true, currentTenantId: '5', isSystemAdmin: true, items: [] }),
      ok({ enableTenant: true, currentTenantId: -1, isSystemAdmin: true, items: [] }),
      ok({ enableTenant: true, currentTenantId: 5, isSystemAdmin: 'true', items: [] }),
      // 成员关系缺必需字段或类型不对
      ok(base({ items: [null] })),
      ok(base({ items: ['x'] })),
      ok(base({ items: [raw({ tenantId: 0 })] })),
      ok(base({ items: [raw({ tenantId: '5' })] })),
      ok(base({ items: [{ ...raw(), canSwitch: undefined }] })),
      ok(base({ items: [{ ...raw(), enable: undefined }] })),
      ok(base({ items: [{ ...raw(), tenantEnable: 'yes' }] })),
      ok(base({ items: [raw({ isCurrent: 'yes' })] })),
    ];
    for (const body of invalid) {
      expect(() => parseTenantsResponse(body), JSON.stringify(body)).toThrow(InvalidTenantResponseError);
    }
  });

  it('技术字段校验错误不把英文细节暴露给用户，界面使用本地化兜底', () => {
    let error: unknown;
    try {
      parseTenantsResponse(ok({ currentTenantId: 0, isSystemAdmin: false, items: [] }));
    } catch (ex) {
      error = ex;
    }
    expect(error).toBeInstanceOf(InvalidTenantResponseError);
    expect((error as Error).message).toBe('');
    expect(describeTenantFailure(error, '租户信息加载失败', '网络异常')).toEqual({
      unauthorized: false,
      message: '租户信息加载失败',
    });
  });

  it('有效响应：未开启多租户与空成员关系是合法结果', () => {
    expect(parseTenantsResponse(ok({ enableTenant: false, currentTenantId: 0, isSystemAdmin: true, items: [] }))).toEqual({
      enableTenant: false,
      currentTenantId: 0,
      isSystemAdmin: true,
      items: [],
    });
    expect(parseTenantsResponse(ok({ EnableTenant: true, CurrentTenantId: 0, IsSystemAdmin: false, Items: [] })).enableTenant).toBe(true);
    expect(parseTenantsResponse(ok({ enableTenant: true, currentTenantId: 5, isSystemAdmin: false, items: [raw()] })).items).toHaveLength(1);
    // isCurrent 可省略（由 currentTenantId 判定）
    const { isCurrent: _omit, ...noCurrent } = raw();
    expect(parseTenantsResponse(ok(base({ items: [noCurrent] }))).items[0].isCurrent).toBe(false);
  });

  it('401/4001 数值业务码与 HTTP 401 依赖全局跳转（页面不重复提示）；其它失败一律在页内显示，含字符串形式的码', () => {
    const api = (code: unknown, message = '后端消息') => Object.assign(new Error(message), { name: 'ApiError', code, response: { code, message } });
    for (const code of [401, 4001]) expect(describeTenantFailure(api(code), '回退', '断网').unauthorized, String(code)).toBe(true);
    expect(describeTenantFailure({ name: 'AxiosError', response: { status: 401 } }, '回退', '断网').unauthorized).toBe(true);
    for (const code of ['401', '4001', 500, '500', 403]) {
      expect(describeTenantFailure(api(code), '回退', '断网'), String(code)).toEqual({ unauthorized: false, message: '后端消息' });
    }
  });

  it('切换成功必须 code===0 且 data===true', () => {
    expect(() => assertSwitchSucceeded({ code: 0, data: true })).not.toThrow();
    const invalid: unknown[] = [
      undefined,
      null,
      '',
      '<html>error</html>',
      {},
      { code: 0 },
      { code: 0, data: false },
      { code: 0, data: 'true' },
      { code: 0, data: 1 },
      { code: '0', data: true },
      { code: 500, data: true, message: '失败' },
      { data: true },
    ];
    for (const body of invalid) {
      expect(() => assertSwitchSucceeded(body), JSON.stringify(body)).toThrow(InvalidTenantResponseError);
    }
  });

  it('无效响应优先展示后端 message，否则回退本地化文案', () => {
    const withMessage = new InvalidTenantResponseError('后端说不行');
    expect(describeTenantFailure(withMessage, '回退', '断网')).toEqual({ unauthorized: false, message: '后端说不行' });
    expect(describeTenantFailure(new InvalidTenantResponseError(), '回退', '断网')).toEqual({ unauthorized: false, message: '回退' });
    try {
      assertSwitchSucceeded({ code: 0, data: false, message: '已在该租户' });
    } catch (error) {
      expect(describeTenantFailure(error, '回退', '断网').message).toBe('已在该租户');
    }
  });
});

describe('顶栏租户切换器', () => {
  const tenants = (...ids: number[]) => ids.map((id) => ({ id, code: `t${id}`, name: `租户${id}` }));

  it('普通用户在租户内始终显示并可返回管理后台，未开启多租户时隐藏', () => {
    const onlyCurrent = buildHeaderTenantOptions({ enableTenant: true, tenantId: 1, tenants: tenants(1) }, '管理后台');
    expect(onlyCurrent.visible).toBe(true);
    expect(onlyCurrent.hasTarget).toBe(true);
    expect(onlyCurrent.options.map((item) => item.id)).toEqual([0, 1]);
    expect(buildHeaderTenantOptions({ enableTenant: true, tenantId: 1, tenants: [] }, '管理后台').options[0].id).toBe(0);
    expect(buildHeaderTenantOptions(null, '管理后台')).toEqual({ options: [], hasTarget: false, visible: false });
    expect(buildHeaderTenantOptions({ enableTenant: false, tenantId: 0, tenants: tenants(1, 2) }, '管理后台')).toEqual({
      options: [],
      hasTarget: false,
      visible: false,
    });
  });

  it('普通用户有其它可切换租户时显示', () => {
    const result = buildHeaderTenantOptions({ enableTenant: true, tenantId: 1, tenants: tenants(1, 2) }, '管理后台');
    expect(result.hasTarget).toBe(true);
    expect(result.options.map((item) => item.id)).toEqual([0, 1, 2]);
  });

  it('管理员在租户内可返回 0；在管理后台仍显示当前租户确认', () => {
    const inTenant = buildHeaderTenantOptions({ enableTenant: true, tenantId: 1, isSystemAdmin: true, tenants: tenants(1) }, '管理后台');
    expect(inTenant.hasTarget).toBe(true);
    expect(inTenant.options[0]).toEqual({ id: 0, label: '管理后台' });
    const atConsole = buildHeaderTenantOptions({ enableTenant: true, tenantId: 0, isSystemAdmin: true, tenants: [] }, '管理后台');
    expect(atConsole.hasTarget).toBe(false);
    expect(atConsole.visible).toBe(true);
    expect(atConsole.options.map((item) => item.id)).toEqual([0]);
    expect(buildHeaderTenantOptions({ enableTenant: true, tenantId: 0, isSystemAdmin: true, tenants: tenants(3) }, '管理后台').hasTarget).toBe(true);
  });
});

describe('词表完整性（我的租户）', () => {
  const languages = ['zh-CN', 'zh-TW', 'en-US', 'ar-SA'];
  const used = ['nav.myTenants', 'nav.systemAdmin', 'nav.tenants', 'status.network', 'common.refresh', 'common.actions', 'common.retry', 'nav.profile', 'nav.menuSearch'];

  it('所有语言都含新增租户词条与本功能用到的公共词条', () => {
    const keys = [...messageKeys('zh-CN').filter((key) => key.startsWith('tenant.')), ...used];
    expect(keys.filter((key) => key.startsWith('tenant.')).length).toBeGreaterThan(20);
    for (const language of languages) {
      const missing = keys.filter((key) => !hasMessage(language, key));
      expect(missing, `${language} 缺失词条`).toEqual([]);
    }
  });

  it('其他语言没有多出 zh-CN 不存在的 tenant 词条，占位符一致', () => {
    const base = messageKeys('zh-CN').filter((key) => key.startsWith('tenant.'));
    for (const language of languages) {
      const extra = messageKeys(language).filter((key) => key.startsWith('tenant.') && !base.includes(key));
      expect(extra, `${language} 多余词条`).toEqual([]);
    }
    setLanguage('zh-CN');
    const zhCount = t('tenant.count', 7);
    expect(zhCount).toContain('7');
    for (const language of languages) {
      setLanguage(language);
      expect(t('tenant.count', 7), language).toContain('7');
    }
    setLanguage('zh-CN');
  });

  it('停用原因词条不再包含“无法切换”，避免与可用切换按钮矛盾', () => {
    for (const language of languages) {
      setLanguage(language);
      for (const key of ['tenant.reasonMemberDisabled', 'tenant.reasonTenantDisabled']) {
        expect(t(key)).not.toBe(key);
        expect(t(key)).not.toContain('无法切换');
        expect(t(key)).not.toContain('無法切換');
        expect(t(key).toLowerCase()).not.toContain('unavailable');
      }
    }
    setLanguage('zh-CN');
  });
});

describe('切换请求参数', () => {
  it('tenantId=0 原样保留，非法值拒绝', () => {
    expect(buildSwitchTenantRequest(0)).toEqual({ params: { tenantId: 0 } });
    expect(buildSwitchTenantRequest(8)).toEqual({ params: { tenantId: 8 } });
    expect(() => buildSwitchTenantRequest(-1)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(1.5)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(Number.NaN)).toThrow(RangeError);
  });
});

describe('错误消息提取', () => {
  const fallback = '回退';
  const network = '断网';

  it('HTTP 400/403/5xx 优先使用后端 message，其次 description', () => {
    for (const status of [400, 403, 500]) {
      const err = { name: 'AxiosError', message: `Request failed with status code ${status}`, response: { status, data: { code: status, message: `后端${status}` } } };
      expect(describeTenantFailure(err, fallback, network)).toEqual({ unauthorized: false, message: `后端${status}` });
    }
    const desc = { response: { status: 500, data: { description: '详情' } } };
    expect(describeTenantFailure(desc, fallback, network).message).toBe('详情');
  });

  it('HTTP 错误无后端消息时回退本地化文案，不泄露 axios 英文', () => {
    const err = { name: 'AxiosError', message: 'Request failed with status code 502', response: { status: 502, data: '<html>bad gateway</html>' } };
    expect(describeTenantFailure(err, fallback, network).message).toBe(fallback);
  });

  it('业务错误（ApiError）读取 message', () => {
    const err = Object.assign(new Error('租户已停用'), { name: 'ApiError', code: 500, response: { code: 500, message: '租户已停用' } });
    expect(describeTenantFailure(err, fallback, network)).toEqual({ unauthorized: false, message: '租户已停用' });
  });

  it('网络错误使用断网文案，其它未知异常用回退文案', () => {
    const net = { name: 'AxiosError', code: 'ERR_NETWORK', message: 'Network Error' };
    expect(describeTenantFailure(net, fallback, network).message).toBe(network);
    expect(describeTenantFailure(new TypeError('boom'), fallback, network).message).toBe(fallback);
    expect(describeTenantFailure(undefined, fallback, network).message).toBe(fallback);
  });

  it('401 标记为未授权且不产生页面消息', () => {
    const http = { name: 'AxiosError', response: { status: 401, data: { message: '请登录' } } };
    expect(describeTenantFailure(http, fallback, network)).toEqual({ unauthorized: true, message: '' });
    const biz = Object.assign(new Error('x'), { name: 'ApiError', code: 401 });
    expect(describeTenantFailure(biz, fallback, network).unauthorized).toBe(true);
  });
});

describe('租户专用请求', () => {
  beforeEach(() => {
    hoisted.clients.length = 0;
    hoisted.calls.length = 0;
    hoisted.clearPageMetaCache.mockClear();
    hoisted.respond = () => ({ code: 0, data: true });
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('切换为 POST 查询参数、无请求体、不带旧租户头，成功后清除本地租户编码', async () => {
    const store = installStorage({ 'cube.naive.tenant': 'old', 'cube.naive.lang': 'en-US' });
    const { switchTenant } = await import('@/api/tenants');

    await switchTenant(0);

    expect(hoisted.calls).toHaveLength(1);
    expect(hoisted.calls[0].config).toEqual({ url: '/Auth/SwitchTenant', method: 'post', params: { tenantId: 0 } });
    expect(hoisted.calls[0].config).not.toHaveProperty('data');
    const headers = hoisted.clients[hoisted.calls[0].clientIndex].options.additionalRequestHeaders!();
    expect(headers).toEqual({ 'Accept-Language': 'en-US' });
    expect(store.has('cube.naive.tenant')).toBe(false);
    expect(hoisted.clearPageMetaCache).toHaveBeenCalledOnce();
  });

  it('切换失败时保留本地租户编码', async () => {
    const store = installStorage({ 'cube.naive.tenant': 'old' });
    const { switchTenant } = await import('@/api/tenants');
    hoisted.respond = () => {
      throw new Error('boom');
    };
    await expect(switchTenant(3)).rejects.toThrow('boom');
    expect(store.get('cube.naive.tenant')).toBe('old');
  });

  it('读取成员关系沿用租户头并归一化响应', async () => {
    installStorage({ 'cube.naive.tenant': 'acme' });
    hoisted.respond = () => ({ code: 0, data: { enableTenant: true, currentTenantId: 5, isSystemAdmin: false, items: [raw()] } });
    const { fetchTenants } = await import('@/api/tenants');

    const result = await fetchTenants();

    expect(hoisted.calls[0].config).toEqual({ url: '/Auth/Tenants', method: 'get' });
    expect(hoisted.clients[hoisted.calls[0].clientIndex].options.additionalRequestHeaders!()).toEqual({ 'X-Tenant': 'acme' });
    expect(result.items).toHaveLength(1);
    expect(result.currentTenantId).toBe(5);
  });

  it('专用客户端不注册全局错误回调，避免重复提示', async () => {
    installStorage();
    hoisted.respond = () => ({ code: 0, data: { enableTenant: false, currentTenantId: 0, isSystemAdmin: false, items: [] } });
    const { fetchTenants } = await import('@/api/tenants');
    await fetchTenants();
    const options = hoisted.clients[0].options as Record<string, unknown>;
    expect(options.onResponseError).toBeUndefined();
    expect(options.onBusinessError).toBeUndefined();
    expect(options.withCredentials).toBeUndefined();
  });

  it('切换遇到 204、HTML 错页、空体、data:false、code≠0、缺字段都按失败：不清缓存、释放切换锁', async () => {
    const bodies: unknown[] = [
      undefined,
      '<html><body>Gateway Error</body></html>',
      '',
      null,
      {},
      { code: 0 },
      { code: 0, data: false },
      { code: 0, data: false, message: '后端拒绝' },
      { code: 500, message: '失败' },
    ];
    for (const body of bodies) {
      const store = installStorage({ 'cube.naive.tenant': 'old' });
      vi.resetModules();
      hoisted.clearPageMetaCache.mockClear();
      hoisted.respond = () => body;
      const { switchTenant, switchingTenantId } = await import('@/api/tenants');

      await expect(switchTenant(4), JSON.stringify(body)).rejects.toMatchObject({ name: 'InvalidTenantResponseError' });

      expect(store.get('cube.naive.tenant'), JSON.stringify(body)).toBe('old');
      expect(hoisted.clearPageMetaCache).not.toHaveBeenCalled();
      expect(switchingTenantId.value).toBeNull();
    }
  });

  it('切换锁：进行中拒绝任何重复调用（含同一目标），失败后释放，成功后保持到刷新', async () => {
    const store = installStorage({ 'cube.naive.tenant': 'old' });
    let release!: (value: unknown) => void;
    hoisted.respond = () => new Promise((resolve) => (release = resolve));
    const { switchTenant, switchingTenantId, TenantSwitchBusyError } = await import('@/api/tenants');

    const first = switchTenant(3);
    expect(switchingTenantId.value).toBe(3);
    await expect(switchTenant(3)).rejects.toBeInstanceOf(TenantSwitchBusyError);
    await expect(switchTenant(0)).rejects.toBeInstanceOf(TenantSwitchBusyError);
    expect(hoisted.calls).toHaveLength(1);

    release({ code: 0, data: false });
    await expect(first).rejects.toMatchObject({ name: 'InvalidTenantResponseError' });
    expect(switchingTenantId.value).toBeNull();
    expect(store.get('cube.naive.tenant')).toBe('old');

    // 失败后可以重试；成功后锁保持（页面随即整页刷新）
    hoisted.respond = () => ({ code: 0, data: true });
    await switchTenant(3);
    expect(hoisted.calls).toHaveLength(2);
    expect(switchingTenantId.value).toBe(3);
    await expect(switchTenant(5)).rejects.toBeInstanceOf(TenantSwitchBusyError);
    expect(store.has('cube.naive.tenant')).toBe(false);
  });

  it('读取成员关系遇到 204、HTML 错页、空体、缺 items 等无效响应时抛错', async () => {
    installStorage();
    const bodies: unknown[] = [undefined, '<html>oops</html>', '', {}, { code: 0, data: null }, { code: 0, data: { enableTenant: true } }];
    for (const body of bodies) {
      vi.resetModules();
      hoisted.respond = () => body;
      const { fetchTenants } = await import('@/api/tenants');
      await expect(fetchTenants(), JSON.stringify(body)).rejects.toMatchObject({ name: 'InvalidTenantResponseError' });
    }
  });
});
