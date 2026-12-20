import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { expectNoOriginViolations, installDocMarker, installOriginGuard } from '../mock-route-guard.ts';

/**
 * SPA-12 我的租户列表页、个人资料摘要与安全切换。
 *
 * 全接口在浏览器侧 mock，不启动 .NET 后端；未登记的接口返回 599 并在用例结束断言为空。
 * mock 服务端按后端真实契约模拟：
 * - 当前租户存放在 HttpOnly Cookie `TenantId-{系统名}`，值为租户数字编号；
 * - 租户解析优先级 X-Tenant（编码）> X-Tenant-Id > 查询参数 tenantId > Cookie；
 * - Cookie 取自 `await request.allHeaders()`，以证明“整页刷新后由服务端 Cookie 决定当前租户”。
 * 异步结果一律等待可观察状态或特定请求（按请求序号），不依赖固定时长或“最后一条请求”。
 */

const SYSTEM_NAME = 'MockSystem';
const TENANT_COOKIE = `TenantId-${SYSTEM_NAME}`;
const STORE_KEY = 'cube.naive.tenant';

interface Member {
  tenantId: number;
  code: string;
  name: string;
  enable: boolean;
  tenantEnable: boolean;
  roleNames: string;
  joinTime: string;
  canSwitch: boolean;
}

interface Failure {
  /** 网络层中断（无响应） */
  abort?: boolean;
  /** HTTP 状态，缺省 200 */
  status?: number;
  /** undefined：默认 JSON 业务消息「后端拒绝 {status}」；null：无响应体（如 204） */
  body?: string | null;
  contentType?: string;
}

interface ServerOptions {
  members: Member[];
  enableTenant?: boolean;
  isSystemAdmin?: boolean;
  initialTenantId?: number;
  /** 管理员进入的本人非成员租户 */
  extraTenants?: { id: number; code: string; name: string }[];
  tenantsFail?: Failure;
  switchFail?: Failure;
  /** 切换响应受控放行：请求到达后等待该 Promise 再响应 */
  switchGate?: Promise<void>;
}

interface RecordedCall {
  /** 全局请求序号，仅用于排序展示 */
  seq: number;
  /** 发出请求的文档序号（X-E2E-Doc）：整页刷新后递增，用来区分“刷新前/刷新后”的请求 */
  doc: number;
  method: string;
  search: string;
  postData: string | null;
  headers: Record<string, string>;
}

interface MockState {
  tenantsCalls: RecordedCall[];
  switchCalls: RecordedCall[];
  infoCalls: RecordedCall[];
  fenceCalls: number;
  unknown: string[];
}

function member(id: number, over: Partial<Member> = {}): Member {
  return {
    tenantId: id,
    code: `t${id}`,
    name: `租户${id}`,
    enable: true,
    tenantEnable: true,
    roleNames: id % 2 ? '租户管理员' : '成员',
    joinTime: `2026-01-${String((id % 28) + 1).padStart(2, '0')}T08:30:00`,
    canSwitch: true,
    ...over,
  };
}

function manyMembers(count: number): Member[] {
  return Array.from({ length: count }, (_, index) => member(index + 1));
}

function isApiPath(path: string): boolean {
  if (path.startsWith('/api/')) return true;
  return /^\/(Auth|Cube|Notify|Sso|Mfa|OAuth|Ai)\//.test(path);
}

async function json(route: Route, data: unknown, extra: Record<string, unknown> = {}): Promise<void> {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0, data, ...extra }) });
}

async function fail(route: Route, failure: Failure): Promise<void> {
  if (failure.abort) return route.abort('failed');
  const status = failure.status ?? 200;
  const body = failure.body === undefined ? JSON.stringify({ code: status, message: `后端拒绝 ${status}` }) : failure.body;
  if (body === null) return route.fulfill({ status });
  const contentType = failure.contentType ?? (body.startsWith('{') ? 'application/json' : 'text/plain');
  return route.fulfill({ status, contentType, body });
}

function parseCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

async function installMockApi(page: Page, context: BrowserContext, baseURL: string, options: ServerOptions): Promise<MockState> {
  const state: MockState = { tenantsCalls: [], switchCalls: [], infoCalls: [], fenceCalls: 0, unknown: [] };
  let seq = 0;
  const enableTenant = options.enableTenant ?? true;
  const known = [
    ...options.members.map((item) => ({ id: item.tenantId, code: item.code, name: item.name })),
    ...(options.extraTenants ?? []),
  ];

  await context.addCookies([
    { name: 'token', value: 'mock-token', url: baseURL },
    { name: TENANT_COOKIE, value: String(options.initialTenantId ?? 0), url: baseURL, httpOnly: true },
  ]);
  const origin = new URL(baseURL).origin;
  installOriginGuard(page, origin);
  await installDocMarker(page);

  // 统计全局 API 错误广播与已出现的提示条数：租户请求走静默客户端，不应触发全局广播
  await page.addInitScript(() => {
    const w = window as unknown as { __apiErrors: number; __toasts: number };
    w.__apiErrors = 0;
    w.__toasts = 0;
    window.addEventListener('cube:api-error', () => {
      w.__apiErrors++;
    });
    const seen = new WeakSet<Element>();
    new MutationObserver(() => {
      document.querySelectorAll('.n-message').forEach((element) => {
        if (seen.has(element)) return;
        seen.add(element);
        w.__toasts++;
      });
    }).observe(document, { childList: true, subtree: true });
  });

  /** 租户解析，与后端 GetTenantId 同序：X-Tenant（编码）> X-Tenant-Id > 查询参数 tenantId > Cookie */
  function resolveTenantId(headers: Record<string, string>, search: URLSearchParams): number {
    const code = headers['x-tenant'];
    if (code) return known.find((item) => item.code === code)?.id ?? -1;
    const id = headers['x-tenant-id'];
    if (id) return Number(id);
    const query = search.get('tenantId');
    if (query) return Number(query);
    return Number(parseCookie(headers.cookie, TENANT_COOKIE) ?? 0);
  }

  async function record(route: Route): Promise<RecordedCall> {
    const request = route.request();
    const headers = await request.allHeaders();
    return {
      seq: ++seq,
      doc: Number(headers['x-e2e-doc'] ?? 0),
      method: request.method(),
      search: new URL(request.url()).search,
      postData: request.postData(),
      headers,
    };
  }

  await page.route('**/*', async (route) => {
    // 非基址 origin 的请求交给 context 级守卫中止并记录
    if (new URL(route.request().url()).origin !== origin) return route.fallback();
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const isProfileXhr = path.toLowerCase() === '/api/admin/user/info';
    if (!isApiPath(path) && !isProfileXhr) return route.fallback();

    if (method === 'GET' && path === '/Auth/Info') {
      const call = await record(route);
      state.infoCalls.push(call);
      const current = enableTenant ? resolveTenantId(call.headers, url.searchParams) : 0;
      const tenant = known.find((item) => item.id === current);
      return json(route, {
        id: 1,
        name: 'admin',
        displayName: '管理员',
        roleName: options.isSystemAdmin ? '系统管理员' : '成员',
        online: true,
        permission: '',
        isSystemAdmin: options.isSystemAdmin === true,
        enableTenant,
        tenantId: current,
        tenantCode: tenant?.code ?? '',
        tenantName: tenant?.name ?? '',
        // 对应后端 GetSwitchable：只含成员关系与租户均可切换的租户
        tenants: enableTenant ? options.members.filter((item) => item.canSwitch).map((item) => ({ id: item.tenantId, code: item.code, name: item.name })) : [],
      });
    }

    if (method === 'GET' && path === '/Auth/Tenants') {
      const call = await record(route);
      state.tenantsCalls.push(call);
      if (options.tenantsFail) return fail(route, options.tenantsFail);
      if (!enableTenant) return json(route, { enableTenant: false, currentTenantId: 0, isSystemAdmin: options.isSystemAdmin === true, items: [] });
      const current = resolveTenantId(call.headers, url.searchParams);
      return json(route, {
        enableTenant: true,
        currentTenantId: current,
        isSystemAdmin: options.isSystemAdmin === true,
        items: options.members.map((item) => ({ ...item, isCurrent: item.tenantId === current })),
      });
    }

    if (method === 'POST' && path === '/Auth/SwitchTenant') {
      const call = await record(route);
      state.switchCalls.push(call);
      if (options.switchGate) await options.switchGate;
      if (options.switchFail) return fail(route, options.switchFail);
      const tenantId = url.searchParams.get('tenantId') ?? '0';
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'set-cookie': `${TENANT_COOKIE}=${tenantId}; Path=/; HttpOnly; SameSite=Lax` },
        body: JSON.stringify({ code: 0, data: true, message: 'Switch succeeded.' }),
      });
    }

    // 栅栏：用于证明“此前发出的请求都已到达 mock”，替代固定时长等待
    if (method === 'GET' && path === '/Auth/Fence') {
      state.fenceCalls++;
      return json(route, true);
    }

    if (isProfileXhr) {
      return json(route, { id: 1, name: 'admin', displayName: '管理员', roleName: '成员', online: true, logins: 3, registerTime: '2026-01-01 00:00:00' });
    }
    if (method === 'GET' && path === '/Cube/MenuTree') return json(route, []);
    if (method === 'GET' && path === '/Cube/Site') return json(route, { name: 'Mock', features: {} });
    if (method === 'GET' && path === '/Notify/Count') return json(route, { count: 0 });
    if (method === 'GET' && path === '/Notify/Recent') return json(route, []);
    if (method === 'GET' && path === '/Notify/Incremental') return json(route, []);
    if (method === 'POST' && path === '/Notify/StreamTicket') return json(route, { ticket: '' });
    if (path === '/Notify/Stream') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
    }

    state.unknown.push(`${method} ${path}`);
    return route.fulfill({ status: 599, contentType: 'text/plain', body: `unexpected ${method} ${path}` });
  });

  return state;
}

async function apiErrorBroadcasts(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __apiErrors: number }).__apiErrors);
}

/** 页面生命周期内出现过的提示条数（含已自动消失的） */
async function toastCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __toasts: number }).__toasts);
}

function headerOf(call: RecordedCall, name: string): string {
  return call.headers[name] ?? '';
}

/** 渲染稳定：等两帧，让已触发的 Vue 更新落地（可观察状态之后的收尾，不是固定时长等待） */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

/** 栅栏：发一条探针请求并等它到达 mock，证明此前发出的请求都已到达，用于断言“没有发出某请求” */
async function fence(page: Page, mock: MockState): Promise<void> {
  const before = mock.fenceCalls;
  await page.evaluate(() => fetch('/Auth/Fence').then(() => undefined));
  await expect.poll(() => mock.fenceCalls).toBe(before + 1);
}

/**
 * 整页刷新之后的第一次同类请求：以文档序号（X-E2E-Doc）严格大于切换请求所在文档为准。
 * 不靠请求序号或到达顺序——布局的慢请求可能在切换在途时仍带旧头发出，它们属于刷新前的文档。
 */
async function firstAfter(calls: RecordedCall[], after: RecordedCall): Promise<RecordedCall> {
  await expect.poll(() => calls.some((call) => call.doc > after.doc)).toBe(true);
  return calls.find((call) => call.doc > after.doc)!;
}

test.afterEach(({ page }) => {
  expectNoOriginViolations(page);
});

function gate(): { promise: Promise<void>; open: () => void } {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** 失败后提示只出现一次：渲染稳定后，全局广播为 0，提示总数符合预期 */
async function expectSingleNotice(page: Page, toasts: number): Promise<void> {
  await settle(page);
  expect(await apiErrorBroadcasts(page)).toBe(0);
  expect(await toastCount(page)).toBe(toasts);
}

/** 切换前先让页面带着旧租户编码加载一次，模拟登录时遗留的 X-Tenant（按服务端优先级它会压过 Cookie） */
async function seedOldTenantCode(page: Page, path: string, code = 't1'): Promise<void> {
  await page.goto(path);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORE_KEY, code]);
  await page.reload();
}

test.describe('SPA-12 我的租户页', () => {
  test('超过 10 条成员关系全部可见、可切换且不分页', async ({ page, context, baseURL }) => {
    const members = manyMembers(13);
    members[2] = member(3, { enable: false, canSwitch: false });
    const mock = await installMockApi(page, context, baseURL!, { members, initialTenantId: 1 });
    await page.goto('/account/tenants');

    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户1');
    await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
    await expect(page.locator('.n-pagination')).toHaveCount(0);
    // 当前租户无切换按钮；12 个非当前租户中，1 个被后端禁止切换
    await expect(page.locator('[data-testid^="tenant-switch-"]')).toHaveCount(11);
    await expect(page.getByTestId('tenant-switch-13')).toBeVisible();
    await expect(page.getByTestId('tenant-current-tag-1')).toBeVisible();
    await expect(page.getByTestId('tenant-unavailable-3')).toBeVisible();
    await expect(page.getByTestId('tenant-reason-3')).toHaveText('成员关系已被停用');
    await expect(page.getByTestId('tenant-row-13')).toContainText('租户管理员');
    expect(mock.unknown).toEqual([]);
  });

  test('列表展示角色、状态、加入时间与停用原因', async ({ page, context, baseURL }) => {
    const members = [
      member(1, { joinTime: '0001-01-01T00:00:00' }),
      member(2, { tenantEnable: false, canSwitch: false }),
      member(3, { enable: false, canSwitch: false }),
    ];
    const mock = await installMockApi(page, context, baseURL!, { members, initialTenantId: 1 });
    await page.goto('/account/tenants');

    await expect(page.getByTestId('tenant-row-1')).toContainText('租户管理员');
    await expect(page.getByTestId('tenant-row-1')).toContainText('-');
    await expect(page.getByTestId('tenant-status-1')).toHaveText('正常');
    await expect(page.getByTestId('tenant-status-2')).toHaveText('租户已停用');
    await expect(page.getByTestId('tenant-reason-2')).toHaveText('租户已被停用');
    await expect(page.getByTestId('tenant-status-3')).toHaveText('成员已停用');
    await expect(page.getByTestId('tenant-reason-3')).toHaveText('成员关系已被停用');
    await expect(page.getByTestId('tenant-unavailable-3')).toHaveText('无法切换');
    await expect(page.getByTestId('tenant-row-3')).toContainText('2026-01-04 08:30:00');
    expect(mock.unknown).toEqual([]);
  });

  test('切换到非零租户：POST 查询参数、空请求体、不带旧租户头，刷新后由 Cookie 决定当前租户', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(4), initialTenantId: 1 });
    await seedOldTenantCode(page, '/account/tenants');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户1');
    // 旧租户编码在读取请求中仍按既有行为附带
    await expect.poll(() => mock.tenantsCalls.some((call) => headerOf(call, 'x-tenant') === 't1')).toBe(true);

    const reloaded = page.waitForEvent('load');
    await page.getByTestId('tenant-switch-3').click();
    await reloaded;

    expect(mock.switchCalls).toHaveLength(1);
    const call = mock.switchCalls[0];
    expect(call.method).toBe('POST');
    expect(new URLSearchParams(call.search).get('tenantId')).toBe('3');
    expect(call.postData ?? '').toBe('');
    expect(headerOf(call, 'x-tenant')).toBe('');
    expect(headerOf(call, 'x-tenant-id')).toBe('');
    expect(parseCookie(call.headers.cookie, TENANT_COOKIE)).toBe('1');

    // 刷新后的第一次读取：不带旧头，Cookie 已是新租户
    const afterTenants = await firstAfter(mock.tenantsCalls, call);
    expect(headerOf(afterTenants, 'x-tenant')).toBe('');
    expect(parseCookie(afterTenants.headers.cookie, TENANT_COOKIE)).toBe('3');
    const afterInfo = await firstAfter(mock.infoCalls, call);
    expect(headerOf(afterInfo, 'x-tenant')).toBe('');
    expect(parseCookie(afterInfo.headers.cookie, TENANT_COOKIE)).toBe('3');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户3');
    expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBeNull();
    expect(await apiErrorBroadcasts(page)).toBe(0);
    expect(mock.unknown).toEqual([]);
  });

  test('系统管理员返回管理后台：tenantId=0 原样下发', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(3), initialTenantId: 2, isSystemAdmin: true });
    await seedOldTenantCode(page, '/account/tenants', 't2');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户2');

    const reloaded = page.waitForEvent('load');
    await page.getByTestId('tenant-back-admin').click();
    await reloaded;

    expect(mock.switchCalls).toHaveLength(1);
    const call = mock.switchCalls[0];
    expect(call.method).toBe('POST');
    expect(call.search).toBe('?tenantId=0');
    expect(call.postData ?? '').toBe('');
    expect(headerOf(call, 'x-tenant')).toBe('');
    expect(headerOf(call, 'x-tenant-id')).toBe('');

    await expect(page.getByTestId('tenants-current-name')).toHaveText('管理后台');
    await expect(page.getByTestId('tenant-back-admin')).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBeNull();
    const afterTenants = await firstAfter(mock.tenantsCalls, call);
    expect(headerOf(afterTenants, 'x-tenant')).toBe('');
    expect(parseCookie(afterTenants.headers.cookie, TENANT_COOKIE)).toBe('0');
    expect(mock.unknown).toEqual([]);
  });

  test('普通用户不显示返回管理后台', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1 });
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户1');
    await expect(page.getByTestId('tenant-back-admin')).toHaveCount(0);
    expect(mock.unknown).toEqual([]);
  });

  test('系统管理员的停用成员关系只要后端下发 canSwitch 就可切换，且不同时显示“无法切换”', async ({ page, context, baseURL }) => {
    const members = [member(1), member(2, { enable: false, canSwitch: true })];
    const mock = await installMockApi(page, context, baseURL!, { members, initialTenantId: 1, isSystemAdmin: true });
    await page.goto('/account/tenants');

    await expect(page.getByTestId('tenant-status-2')).toHaveText('成员已停用');
    await expect(page.getByTestId('tenant-reason-2')).toHaveText('成员关系已被停用');
    await expect(page.getByTestId('tenant-switch-2')).toBeEnabled();
    await expect(page.getByTestId('tenant-unavailable-2')).toHaveCount(0);
    await expect(page.getByTestId('tenant-row-2')).not.toContainText('无法切换');

    const reloaded = page.waitForEvent('load');
    await page.getByTestId('tenant-switch-2').click();
    await reloaded;
    expect(new URLSearchParams(mock.switchCalls[0].search).get('tenantId')).toBe('2');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户2');
  });

  test('管理员进入本人非成员租户时，当前租户名取自 /Auth/Info 的 tenantName', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, {
      members: manyMembers(2),
      initialTenantId: 99,
      isSystemAdmin: true,
      extraTenants: [{ id: 99, code: 'ext', name: '外部租户' }],
    });
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-current-name')).toHaveText('外部租户');
    await expect(page.getByTestId('tenants-current')).toContainText('ext');
    await expect(page.getByTestId('tenant-back-admin')).toBeVisible();
    expect(mock.unknown).toEqual([]);
  });

  test('未开启多租户时显示友好提示，用户菜单与资料摘要不出现租户入口', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: [], enableTenant: false });
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-not-enabled')).toContainText('站点未开启多租户');
    await expect(page.getByTestId('tenants-error')).toHaveCount(0);

    await page.locator('.user-trigger').click();
    await expect(page.locator('.n-dropdown-option').filter({ hasText: '个人资料' })).toBeVisible();
    await expect(page.locator('.n-dropdown-option').filter({ hasText: '我的租户' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.goto('/account/profile');
    await expect(page.getByText('登录次数')).toBeVisible();
    await expect(page.getByTestId('profile-tenants')).toHaveCount(0);
    expect(mock.unknown).toEqual([]);
  });
});

test.describe('SPA-12 错误只在页面内提示一次', () => {
  const failures: { name: string; failure: Failure; expected: string | null }[] = [
    { name: 'HTTP 400', failure: { status: 400 }, expected: '后端拒绝 400' },
    { name: 'HTTP 403', failure: { status: 403 }, expected: '后端拒绝 403' },
    { name: 'HTTP 500', failure: { status: 500 }, expected: '后端拒绝 500' },
    { name: 'HTTP 502 非 JSON 响应', failure: { status: 502, body: 'bad gateway' }, expected: null },
    { name: '网络错误', failure: { abort: true }, expected: '网络不可用，请检查连接' },
  ];

  for (const item of failures) {
    test(`加载失败：${item.name}`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1, tenantsFail: item.failure });
      await page.goto('/account/tenants');

      const alert = page.getByTestId('tenants-error');
      await expect(alert).toHaveCount(1);
      await expect(alert).toContainText(item.expected ?? '租户信息加载失败');
      await expectSingleNotice(page, 0);
      await fence(page, mock);
      expect(mock.tenantsCalls).toHaveLength(1);
    });

    test(`切换失败：${item.name}`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(3), initialTenantId: 1, switchFail: item.failure });
      await seedOldTenantCode(page, '/account/tenants');
      await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
      await page.getByTestId('tenant-switch-2').click();

      const alert = page.getByTestId('tenants-error');
      await expect(alert).toHaveCount(1);
      await expect(alert).toContainText(item.expected ?? '切换租户失败');
      await expectSingleNotice(page, 0);
      expect(mock.switchCalls).toHaveLength(1);
      // 失败不应清除本地租户编码，也不应刷新页面
      expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBe('t1');
      expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
      await expect(page.getByTestId('tenant-switch-2')).toBeEnabled();
    });
  }

  test('401 保持全局行为：回到登录页，不在租户页重复提示', async ({ page, context, baseURL }) => {
    await installMockApi(page, context, baseURL!, {
      members: manyMembers(2),
      initialTenantId: 1,
      tenantsFail: { status: 401, body: JSON.stringify({ code: 401, message: '请登录' }) },
    });
    await page.goto('/account/tenants');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByTestId('tenants-error')).toHaveCount(0);
  });
});

test.describe('SPA-12 个人资料摘要与入口', () => {
  test('资料页展示当前租户、成员标签与查看全部入口', async ({ page, context, baseURL }) => {
    const members = [member(1), member(2, { enable: false, canSwitch: false }), member(3)];
    const mock = await installMockApi(page, context, baseURL!, { members, initialTenantId: 1 });
    await page.goto('/account/profile');

    const summary = page.getByTestId('profile-tenants');
    await expect(summary).toBeVisible();
    await expect(page.getByTestId('profile-current-tenant')).toHaveText('租户1');
    await expect(summary.locator('[data-testid^="profile-tenant-"]')).toHaveCount(3);
    await expect(page.getByTestId('profile-tenant-2')).toContainText('成员已停用');

    await page.getByTestId('profile-tenants-more').click();
    await expect(page).toHaveURL(/\/account\/tenants$/);
    await expect(page.getByTestId('tenants-page')).toBeVisible();
    expect(mock.unknown).toEqual([]);
  });

  test('资料摘要加载失败只在摘要卡片内提示，不影响资料与全局', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1, tenantsFail: { status: 500 } });
    await page.goto('/account/profile');
    await expect(page.getByTestId('profile-tenants-error')).toContainText('后端拒绝 500');
    await expect(page.getByText('登录次数')).toBeVisible();
    await expectSingleNotice(page, 0);
    await fence(page, mock);
    expect(mock.tenantsCalls).toHaveLength(1);
  });

  test('用户菜单可进入我的租户', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1 });
    await page.goto('/account/profile');
    await page.locator('.user-trigger').click();
    await page.locator('.n-dropdown-option').filter({ hasText: '我的租户' }).click();
    await expect(page).toHaveURL(/\/account\/tenants$/);
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户1');
    expect(mock.unknown).toEqual([]);
  });

  test('顶栏租户切换器只列出可切换租户，切换同样走查询参数且不带旧租户头', async ({ page, context, baseURL }) => {
    const members = [member(1), member(2, { enable: false, canSwitch: false }), member(3)];
    const mock = await installMockApi(page, context, baseURL!, { members, initialTenantId: 1 });
    await seedOldTenantCode(page, '/account/profile');

    await page.locator('.tenant-chip').click();
    const options = page.locator('.n-dropdown-option');
    await expect(options.filter({ hasText: '租户3' })).toBeVisible();
    await expect(options.filter({ hasText: '租户2' })).toHaveCount(0);

    const reloaded = page.waitForEvent('load');
    await options.filter({ hasText: '租户3' }).click();
    await reloaded;

    const call = mock.switchCalls[0];
    expect(call.method).toBe('POST');
    expect(call.search).toBe('?tenantId=3');
    expect(call.postData ?? '').toBe('');
    expect(headerOf(call, 'x-tenant')).toBe('');
    expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBeNull();
    const afterInfo = await firstAfter(mock.infoCalls, call);
    expect(headerOf(afterInfo, 'x-tenant')).toBe('');
    expect(parseCookie(afterInfo.headers.cookie, TENANT_COOKIE)).toBe('3');
    await expect(page.locator('.tenant-label')).toHaveText('租户3');
  });

  test('顶栏切换失败只提示一次后端真实消息', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, {
      members: manyMembers(3),
      initialTenantId: 1,
      switchFail: { status: 403 },
    });
    await page.goto('/account/profile');
    await page.locator('.tenant-chip').click();
    await page.locator('.n-dropdown-option').filter({ hasText: '租户3' }).click();

    await expect(page.locator('.n-message')).toHaveCount(1);
    await expect(page.locator('.n-message')).toContainText('后端拒绝 403');
    await expectSingleNotice(page, 1);
    expect(mock.switchCalls).toHaveLength(1);
  });
});

test.describe('SPA-12 无效响应按失败处理', () => {
  const json200 = (body: unknown): Failure => ({ status: 200, body: JSON.stringify(body) });
  const html: Failure = { status: 200, body: '<html><body>Gateway Error</body></html>', contentType: 'text/html' };
  const emptyBody: Failure = { status: 200, body: '', contentType: 'application/json' };

  /** 切换：204、HTML 错页、空体、data:false、缺 data、code≠0 */
  const switchCases: { name: string; failure: Failure; expected: string }[] = [
    { name: '204 无内容', failure: { status: 204, body: null }, expected: '切换租户失败' },
    { name: 'HTTP 200 HTML 错页', failure: html, expected: '切换租户失败' },
    { name: 'HTTP 200 空体', failure: emptyBody, expected: '切换租户失败' },
    { name: '{code:0,data:false}', failure: json200({ code: 0, data: false }), expected: '切换租户失败' },
    { name: '{code:0,data:false} 带后端消息', failure: json200({ code: 0, data: false, message: '租户状态已变化' }), expected: '租户状态已变化' },
    { name: '缺 data', failure: json200({ code: 0 }), expected: '切换租户失败' },
    { name: 'code≠0 业务错误', failure: json200({ code: 500, message: '后端业务拒绝' }), expected: '后端业务拒绝' },
  ];

  /** 读取：204、HTML 错页、空体、缺 items、缺 enableTenant、data 为空 */
  const loadCases: { name: string; failure: Failure }[] = [
    { name: '204 无内容', failure: { status: 204, body: null } },
    { name: 'HTTP 200 HTML 错页', failure: html },
    { name: 'HTTP 200 空体', failure: emptyBody },
    { name: '缺 items', failure: json200({ code: 0, data: { enableTenant: true, currentTenantId: 1 } }) },
    { name: '缺 enableTenant', failure: json200({ code: 0, data: { items: [] } }) },
    { name: 'data 为 null', failure: json200({ code: 0, data: null }) },
    { name: '空对象', failure: json200({}) },
  ];

  for (const item of switchCases) {
    test(`我的租户页切换：${item.name}`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(3), initialTenantId: 1, switchFail: item.failure });
      await seedOldTenantCode(page, '/account/tenants');
      await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
      await page.getByTestId('tenant-switch-2').click();

      await expect(page.getByTestId('tenants-error')).toHaveCount(1);
      await expect(page.getByTestId('tenants-error')).toContainText(item.expected);
      await expectSingleNotice(page, 0);
      expect(mock.switchCalls).toHaveLength(1);
      expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBe('t1');
      expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
      await expect(page.getByTestId('tenant-switch-2')).toBeEnabled();
    });

    test(`顶栏切换：${item.name}`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(3), initialTenantId: 1, switchFail: item.failure });
      await seedOldTenantCode(page, '/account/profile');
      await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
      await page.locator('.tenant-chip').click();
      await page.locator('.n-dropdown-option').filter({ hasText: '租户3' }).click();

      await expect(page.locator('.n-message')).toHaveCount(1);
      await expect(page.locator('.n-message')).toContainText(item.expected);
      await expectSingleNotice(page, 1);
      expect(mock.switchCalls).toHaveLength(1);
      expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBe('t1');
      expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
      // 锁已释放：顶栏入口恢复可用
      await page.locator('.tenant-chip').click();
      await expect(page.locator('.n-dropdown-option-body--disabled')).toHaveCount(0);
    });
  }

  for (const item of loadCases) {
    test(`我的租户页读取：${item.name} 显示加载失败，不当作未开启或无租户`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1, tenantsFail: item.failure });
      await page.goto('/account/tenants');

      await expect(page.getByTestId('tenants-error')).toHaveCount(1);
      await expect(page.getByTestId('tenants-error')).toContainText('租户信息加载失败');
      await expect(page.getByTestId('tenants-not-enabled')).toHaveCount(0);
      await expect(page.getByTestId('tenants-empty')).toHaveCount(0);
      await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(0);
      await expectSingleNotice(page, 0);
      expect(mock.unknown).toEqual([]);
    });

    test(`个人资料摘要读取：${item.name} 只在卡片内提示（站点开启多租户）`, async ({ page, context, baseURL }) => {
      const mock = await installMockApi(page, context, baseURL!, { members: manyMembers(2), initialTenantId: 1, tenantsFail: item.failure });
      await page.goto('/account/profile');

      await expect(page.getByTestId('profile-tenants-error')).toContainText('租户信息加载失败');
      await expect(page.getByText('登录次数')).toBeVisible();
      await expectSingleNotice(page, 0);
      expect(mock.unknown).toEqual([]);
    });
  }

  test('个人资料摘要：即使 /Auth/Info 未标记开启多租户，无效响应也要在卡片内提示而不是隐藏', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, {
      members: [],
      enableTenant: false,
      tenantsFail: { status: 204, body: null },
    });
    await page.goto('/account/profile');
    await expect(page.getByTestId('profile-tenants-error')).toContainText('租户信息加载失败');
    await expectSingleNotice(page, 0);
    expect(mock.unknown).toEqual([]);
  });

  test('有效的“未开启多租户”与“空成员关系”仍是合法结果，不报错', async ({ page, context, baseURL }) => {
    const mock = await installMockApi(page, context, baseURL!, { members: [], initialTenantId: 0 });
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-empty')).toContainText('你还没有加入任何租户');
    await expect(page.getByTestId('tenants-error')).toHaveCount(0);
    expect(mock.unknown).toEqual([]);
  });
});

test.describe('SPA-12 顶栏与我的租户页共用切换锁', () => {
  const tenantOptionCount = 5; // 4 个可切换租户 + 系统管理员的“管理后台”

  async function openChip(page: Page): Promise<void> {
    await page.locator('.tenant-chip').click();
    await expect(page.locator('.n-dropdown-option').filter({ hasText: '我的租户' })).toBeVisible();
  }

  test('从我的租户页发起：页面与顶栏所有切换入口禁用，重复调用被拒绝，放行后正常刷新', async ({ page, context, baseURL }) => {
    const release = gate();
    const mock = await installMockApi(page, context, baseURL!, {
      members: manyMembers(4),
      initialTenantId: 1,
      isSystemAdmin: true,
      switchGate: release.promise,
    });
    await seedOldTenantCode(page, '/account/tenants');

    await page.getByTestId('tenant-switch-2').click();
    await expect.poll(() => mock.switchCalls.length).toBe(1);

    // 页面入口：行按钮与返回管理后台全部禁用
    await expect(page.locator('[data-testid^="tenant-switch-"]:not([disabled])')).toHaveCount(0);
    await expect(page.getByTestId('tenant-back-admin')).toBeDisabled();
    // 顶栏入口：全部切换选项禁用，强行点击也不会再发请求
    await openChip(page);
    await expect(page.locator('.n-dropdown-option-body--disabled')).toHaveCount(tenantOptionCount);
    await page.locator('.n-dropdown-option').filter({ hasText: '租户3' }).click({ force: true });
    await page.locator('.n-dropdown-option').filter({ hasText: '租户2' }).click({ force: true });
    await fence(page, mock);
    expect(mock.switchCalls).toHaveLength(1);

    const reloaded = page.waitForEvent('load');
    release.open();
    await reloaded;
    await expect(page.getByTestId('tenants-current-name')).toHaveText('租户2');
    expect(mock.switchCalls).toHaveLength(1);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBeNull();
  });

  test('从顶栏发起：顶栏自身不能连发，我的租户页入口同时禁用，放行后回到首页', async ({ page, context, baseURL }) => {
    const release = gate();
    const mock = await installMockApi(page, context, baseURL!, {
      members: manyMembers(4),
      initialTenantId: 1,
      isSystemAdmin: true,
      switchGate: release.promise,
    });
    await seedOldTenantCode(page, '/account/tenants');

    await openChip(page);
    await page.locator('.n-dropdown-option').filter({ hasText: '租户3' }).click();
    await expect.poll(() => mock.switchCalls.length).toBe(1);

    // 顶栏自身：再次打开后所有切换选项禁用，连发被拒绝
    await openChip(page);
    await expect(page.locator('.n-dropdown-option-body--disabled')).toHaveCount(tenantOptionCount);
    await page.locator('.n-dropdown-option').filter({ hasText: '租户3' }).click({ force: true });
    await page.locator('.n-dropdown-option').filter({ hasText: '租户4' }).click({ force: true });
    // 页面入口同样禁用
    await expect(page.locator('[data-testid^="tenant-switch-"]:not([disabled])')).toHaveCount(0);
    await expect(page.getByTestId('tenant-back-admin')).toBeDisabled();
    await fence(page, mock);
    expect(mock.switchCalls).toHaveLength(1);

    const reloaded = page.waitForEvent('load');
    release.open();
    await reloaded;
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.locator('.tenant-label')).toHaveText('租户3');
    expect(mock.switchCalls).toHaveLength(1);
  });

  test('进行中的切换失败后释放锁：所有入口恢复，可以重试', async ({ page, context, baseURL }) => {
    const release = gate();
    const mock = await installMockApi(page, context, baseURL!, {
      members: manyMembers(4),
      initialTenantId: 1,
      isSystemAdmin: true,
      switchGate: release.promise,
      switchFail: { status: 500 },
    });
    await seedOldTenantCode(page, '/account/tenants');

    await page.getByTestId('tenant-switch-2').click();
    await expect.poll(() => mock.switchCalls.length).toBe(1);
    await expect(page.getByTestId('tenant-switch-3')).toBeDisabled();

    release.open();
    await expect(page.getByTestId('tenants-error')).toContainText('后端拒绝 500');
    await expect(page.getByTestId('tenant-switch-3')).toBeEnabled();
    await expect(page.getByTestId('tenant-back-admin')).toBeEnabled();
    await openChip(page);
    await expect(page.locator('.n-dropdown-option-body--disabled')).toHaveCount(0);
    await page.locator('.n-dropdown-option').filter({ hasText: '租户4' }).click();
    await expect.poll(() => mock.switchCalls.length).toBe(2);
    expect(new URLSearchParams(mock.switchCalls[1].search).get('tenantId')).toBe('4');
  });
});
