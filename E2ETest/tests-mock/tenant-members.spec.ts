import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * SPA-63 租户成员入口的 tenantId 透传与作用域隔离。
 *
 * 前端服务由 playwright.mock.config.ts 启动，所有后端接口在浏览器侧拦截；
 * 不启动 .NET 后端、不访问数据库。未登记接口返回 599 并在用例结束断言为空。
 */

const META = {
  entity: { name: 'TenantUser', displayName: '租户成员', primaryKey: 'Id' },
  list: [
    { name: 'TenantName', displayName: '租户', typeName: 'String' },
    { name: 'UserName', displayName: '用户', typeName: 'String' },
    { name: 'Enable', displayName: '启用', typeName: 'Boolean' },
  ],
  search: [
    { name: 'q', displayName: '关键字', typeName: 'String', kind: 'keyword' },
    // 真实 /meta 含有 TenantId 搜索字段，必须被入口路由 tenantId 覆盖且不能参与业务筛选
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32', itemType: 'number' },
  ],
  addForm: [],
  editForm: [{ name: 'UserName', displayName: '用户', typeName: 'String' }],
  detail: [{ name: 'UserName', displayName: '用户', typeName: 'String' }],
  ui: {},
  setting: {
    enableNavbar: true,
    isReadOnly: false,
    enableAdd: false,
    enableEdit: true,
    enableDelete: true,
    enableToolbar: true,
    enableFooter: false,
  },
};

const DEMO_META = {
  entity: { name: 'Demo', displayName: '演示', primaryKey: 'Id' },
  list: [
    { name: 'Name', displayName: '名称', typeName: 'String' },
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
  ],
  search: [
    { name: 'q', displayName: '关键字', typeName: 'String', kind: 'keyword' },
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32', itemType: 'number' },
  ],
  addForm: [],
  editForm: [],
  detail: [],
  ui: {},
  setting: {
    enableNavbar: true,
    isReadOnly: false,
    enableAdd: false,
    enableEdit: false,
    enableDelete: true,
    enableToolbar: true,
  },
};

interface Call {
  params: URLSearchParams;
}

interface MockState {
  metaCalls: Call[];
  listCalls: Call[];
  detailCalls: Call[];
  deleteCalls: Call[];
  exportCalls: Call[];
  demoCalls: Call[];
  demoExportCalls: Call[];
  demoDeleteCalls: Call[];
  unknown: string[];
}

interface MockOptions {
  /** 首次 meta 延迟（毫秒），模拟首屏元数据在途 */
  delayFirstMeta?: number;
  /** 首次列表延迟（毫秒），模拟首屏列表在途 */
  delayFirstList?: number;
  /** 详情延迟（毫秒），模拟旧详情晚到 */
  delayDetail?: number;
}

function isApiPath(path: string): boolean {
  if (path.startsWith('/api/')) return true;
  return /^\/(Auth|Cube|Notify|Sso|Mfa|OAuth|Ai)\//.test(path);
}

async function json(route: Route, data: unknown, extra: Record<string, unknown> = {}): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 0, data, ...extra }),
  });
}

function delay(ms?: number): Promise<void> {
  return ms && ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function tenantRows(tenantId: number, keyword: string | null): Record<string, unknown>[] {
  if (keyword) return [{ id: 1, tenantName: `租户${tenantId}`, userName: keyword, enable: true }];
  return [
    { id: 1, tenantName: `租户${tenantId}`, userName: `租户${tenantId}成员A`, enable: true },
    { id: 2, tenantName: `租户${tenantId}`, userName: `租户${tenantId}成员B`, enable: true },
  ];
}

async function installMockApi(page: Page, options: MockOptions = {}): Promise<MockState> {
  const state: MockState = {
    metaCalls: [],
    listCalls: [],
    detailCalls: [],
    deleteCalls: [],
    exportCalls: [],
    demoCalls: [],
    demoExportCalls: [],
    demoDeleteCalls: [],
    unknown: [],
  };

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const lower = path.toLowerCase();
    const method = request.method();
    if (!isApiPath(path)) return route.fallback();

    if (method === 'GET' && path === '/Auth/Info') {
      return json(route, { name: 'admin', displayName: '管理员', isSystemAdmin: true, permission: '', online: true });
    }
    if (method === 'GET' && path === '/Cube/MenuTree') return json(route, []);
    if (method === 'GET' && path === '/Cube/Site') return json(route, { name: 'Mock', features: {} });
    if (method === 'GET' && path === '/Cube/GetPageConfig') return json(route, null);
    if (method === 'GET' && path === '/Notify/Count') return json(route, { count: 0 });
    if (method === 'GET' && path === '/Notify/Recent') return json(route, []);
    if (method === 'GET' && path === '/Notify/Incremental') return json(route, []);
    if (method === 'POST' && path === '/Notify/StreamTicket') return json(route, { ticket: '' });
    if (path === '/Notify/Stream') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
    }

    if (method === 'GET' && lower === '/api/admin/demo/meta') return json(route, DEMO_META);
    if (method === 'GET' && lower === '/api/admin/demo/charts') return json(route, []);
    if (method === 'GET' && lower === '/api/admin/demo/export') {
      state.demoExportCalls.push({ params: url.searchParams });
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'id,name\n1,demo\n' });
    }
    if (method === 'DELETE' && lower === '/api/admin/demo') {
      state.demoDeleteCalls.push({ params: url.searchParams });
      return json(route, 1);
    }
    if (method === 'GET' && lower === '/api/admin/demo') {
      state.demoCalls.push({ params: url.searchParams });
      return json(route, [{ id: 1, name: '演示行', tenantId: 9 }], {
        page: { totalCount: 1, pageIndex: 1, pageSize: 20 },
      });
    }
    if (method === 'GET' && lower === '/api/admin/tenantuser/meta') {
      state.metaCalls.push({ params: url.searchParams });
      if (state.metaCalls.length === 1) await delay(options.delayFirstMeta);
      return json(route, META);
    }
    if (method === 'GET' && lower === '/api/admin/tenantuser/charts') return json(route, []);
    if (method === 'GET' && /^\/api\/admin\/tenantuser\/1$/i.test(path)) {
      state.detailCalls.push({ params: url.searchParams });
      await delay(options.delayDetail);
      return json(route, { id: 1, tenantName: '租户5', userName: '旧详情A', enable: true });
    }
    if (method === 'GET' && lower === '/api/admin/tenantuser/export') {
      state.exportCalls.push({ params: url.searchParams });
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'id,name\n1,member\n' });
    }
    if (method === 'DELETE' && lower === '/api/admin/tenantuser') {
      state.deleteCalls.push({ params: url.searchParams });
      return json(route, 1);
    }
    if (method === 'GET' && lower === '/api/admin/tenantuser') {
      const params = url.searchParams;
      state.listCalls.push({ params });
      const tenantId = Number(params.get('tenantId') ?? 0);
      if (!tenantId) {
        // 对应后端 Index 的明确拒绝：缺少 tenantId 时不返回列表
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ code: 400, message: '请从租户列表的成员入口进入。' }),
        });
      }
      if (state.listCalls.length === 1) await delay(options.delayFirstList);
      const pageIndex = Number(params.get('pageIndex') ?? 1);
      const totalCount = tenantId === 6 ? 42 : 60;
      return json(route, tenantRows(tenantId, params.get('q')), {
        page: { totalCount, pageIndex, pageSize: 20 },
      });
    }

    state.unknown.push(`${method} ${path}`);
    return route.fulfill({ status: 599, contentType: 'text/plain', body: `unexpected ${method} ${path}` });
  });

  return state;
}

function lastCall(calls: Call[]): URLSearchParams {
  const call = calls.at(-1);
  if (!call) throw new Error('尚未发生目标请求');
  return call.params;
}

function expectAllTenant(state: MockState, tenantId: number): void {
  expect(state.listCalls.length).toBeGreaterThan(0);
  for (const call of state.listCalls) {
    expect(call.params.get('tenantId')).toBe(String(tenantId));
  }
}

function tenantParamEntries(params: URLSearchParams): [string, string][] {
  return [...params.entries()].filter(([key]) => key.toLowerCase() === 'tenantid');
}

function expectOnlyRouteTenant(params: URLSearchParams, tenantId: number): void {
  expect(tenantParamEntries(params)).toEqual([['tenantId', String(tenantId)]]);
}

async function setTenantFilter(page: Page, value: number): Promise<void> {
  const item = page.locator('.n-form-item').filter({ hasText: '租户编号' }).first();
  await item.locator('input').fill(String(value));
}

async function switchTenant(page: Page, tenantId: number): Promise<void> {
  await page.evaluate((id) => {
    window.history.pushState({}, '', `/Admin/TenantUser?tenantId=${id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, tenantId);
}

test('有效入口初次请求及筛选、重置、翻页、排序都保留 tenantId', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');

  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');
  expectAllTenant(mock, 5);

  // 筛选：关键字请求仍带入口租户
  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => lastCall(mock.listCalls).get('q')).toBe('alice');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('alice');

  // 重置：清掉关键字但不丢入口租户
  await page.getByRole('button', { name: '重置' }).click();
  await expect.poll(() => lastCall(mock.listCalls).get('q')).toBeNull();
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');

  // 翻页：页索引随请求提交，租户范围保持
  const beforePage = mock.listCalls.length;
  await page.locator('.n-pagination-item').filter({ hasText: '2' }).first().click();
  await expect.poll(() => mock.listCalls.length).toBeGreaterThan(beforePage);
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');
  expect(lastCall(mock.listCalls).get('pageIndex')).toBe('2');

  // 排序：排序参数与租户范围同时保留
  await page.getByRole('columnheader', { name: /用户/ }).click();
  await expect.poll(() => lastCall(mock.listCalls).get('sort')).toBe('UserName');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');

  expectAllTenant(mock, 5);
  expect(mock.unknown).toEqual([]);
});

test('取消排序后列表与导出都不再携带旧 sort/desc', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  const header = page.getByRole('columnheader', { name: /用户/ });
  // NaiveUI 排序循环：descend → ascend → 取消
  await header.click();
  await expect.poll(() => lastCall(mock.listCalls).get('sort')).toBe('UserName');
  expect(lastCall(mock.listCalls).get('desc')).toBe('true');

  await header.click();
  await expect.poll(() => lastCall(mock.listCalls).get('desc')).toBe('false');

  await header.click();
  await expect.poll(() => lastCall(mock.listCalls).get('sort')).toBeNull();
  expect(lastCall(mock.listCalls).get('desc')).toBeNull();
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');

  // 导出必须沿用清除后的列表参数，不能继续带旧排序
  await page.getByRole('button', { name: '导出' }).click();
  await page.locator('.n-dropdown-option').filter({ hasText: '导出 CSV' }).click();
  await expect.poll(() => mock.exportCalls.length).toBe(1);
  const exported = lastCall(mock.exportCalls);
  expect(exported.get('format')).toBe('Csv');
  expect(exported.get('tenantId')).toBe('5');
  expect(exported.get('sort')).toBeNull();
  expect(exported.get('desc')).toBeNull();

  expect(mock.unknown).toEqual([]);
});

test('同路由切换 tenantId 立即清掉旧租户并请求新租户', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  const beforeSwitch = mock.listCalls.length;
  await switchTenant(page, 6);

  await expect(page.locator('.n-data-table-tbody')).not.toContainText('租户5成员A');
  await expect.poll(() => mock.listCalls.length).toBeGreaterThan(beforeSwitch);
  await expect.poll(() => lastCall(mock.listCalls).get('tenantId')).toBe('6');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('6');
  expect(mock.unknown).toEqual([]);
});

test('离开动态页后应用级批删确认永久失效，返回同地址不能复活', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  const firstRow = page.locator('.n-data-table-tbody .n-data-table-tr').first();
  await firstRow.locator('.n-checkbox').click();
  await page.getByRole('button', { name: '批量删除' }).first().click();
  const dialog = page.locator('.n-dialog').filter({ hasText: '批量删除' });
  await expect(dialog).toBeVisible();

  // SPA 离开动态页，再后退回同一地址；应用级 Provider 可能保留旧确认
  await page.evaluate(() => {
    window.history.pushState({}, '', '/403');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/403$/);
  await expect(page.locator('.dynamic-page')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/Admin\/TenantUser\?tenantId=5/);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  await expect(dialog).toBeHidden();
  const confirm = dialog.getByRole('button', { name: '删除' });
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.click();
    await page.waitForTimeout(300);
  }
  expect(mock.deleteCalls).toEqual([]);
  expect(mock.unknown).toEqual([]);
});

test('分页统计展示当前租户总数', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');
  const pager = page.locator('.n-pagination');
  await expect(pager).toContainText('共 60 条');

  await page.locator('.n-pagination-item').filter({ hasText: '2' }).first().click();
  await expect.poll(() => lastCall(mock.listCalls).get('pageIndex')).toBe('2');
  await expect(pager).toContainText('共 60 条');

  await switchTenant(page, 6);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  await expect(pager).toContainText('共 42 条');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('6');
  expect(mock.unknown).toEqual([]);
});

test('在途列表期间只改 URL hash 不能让请求永久失效', async ({ page }) => {
  const mock = await installMockApi(page, { delayFirstList: 700 });
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect.poll(() => mock.listCalls.length).toBe(1);

  await page.evaluate(() => {
    window.history.pushState({}, '', '/Admin/TenantUser?tenantId=5#details');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');
  await expect(page.locator('.n-pagination')).toContainText('共 60 条');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('5');
  expect(mock.unknown).toEqual([]);
});

test('危险确认切换租户后作废，不得发出删除请求', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  // 先制造一个真实筛选条件，使“删除全部”可用
  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => lastCall(mock.listCalls).get('q')).toBe('alice');

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.n-modal').filter({ hasText: '删除全部匹配记录？' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('删除全部').fill('删除全部');

  await switchTenant(page, 6);
  await expect(dialog).toBeHidden();

  // 若旧确认框仍可见（回归场景），再次确认也不能发出删除
  const confirm = dialog.getByRole('button', { name: '删除全部' });
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.click();
    await page.waitForTimeout(300);
  }
  expect(mock.deleteCalls).toEqual([]);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  expect(mock.unknown).toEqual([]);
});

test('旧详情延迟返回不能回填或重新打开旧编辑弹窗', async ({ page }) => {
  const mock = await installMockApi(page, { delayDetail: 700 });
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();
  await expect.poll(() => mock.detailCalls.length).toBe(1);

  await switchTenant(page, 6);
  await page.waitForTimeout(900);

  await expect(page.locator('.n-modal')).toHaveCount(0);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  expect(mock.detailCalls.length).toBe(1);
  expect(mock.unknown).toEqual([]);
});

test('首屏旧列表延迟返回不覆盖新租户', async ({ page }) => {
  const mock = await installMockApi(page, { delayFirstList: 700 });
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect.poll(() => mock.listCalls.length).toBe(1);

  await switchTenant(page, 6);
  await expect.poll(() => mock.listCalls.some((call) => call.params.get('tenantId') === '6')).toBe(true);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');

  await page.waitForTimeout(900);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  await expect(page.locator('.n-data-table-tbody')).not.toContainText('租户5成员A');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('6');
  expect(mock.unknown).toEqual([]);
});

test('首屏 meta 在途时切换租户使旧请求失效并加载新租户', async ({ page }) => {
  const mock = await installMockApi(page, { delayFirstMeta: 700 });
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect.poll(() => mock.metaCalls.length).toBe(1);

  await switchTenant(page, 6);
  await expect.poll(() => mock.metaCalls.length).toBeGreaterThan(1);
  await expect.poll(() => mock.listCalls.some((call) => call.params.get('tenantId') === '6')).toBe(true);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');

  await page.waitForTimeout(900);
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户6成员A');
  expect(lastCall(mock.listCalls).get('tenantId')).toBe('6');
  expect(mock.unknown).toEqual([]);
});

test('搜索字段 TenantId 与入口 tenantId 冲突时，列表/导出/删除只带唯一路由 tenantId', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  await setTenantFilter(page, 9);
  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => lastCall(mock.listCalls).get('q')).toBe('alice');
  expectOnlyRouteTenant(lastCall(mock.listCalls), 5);

  await page.getByRole('button', { name: '导出' }).click();
  await page.locator('.n-dropdown-option').filter({ hasText: '导出 CSV' }).click();
  await expect.poll(() => mock.exportCalls.length).toBe(1);
  expectOnlyRouteTenant(lastCall(mock.exportCalls), 5);

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.n-modal').filter({ hasText: '删除全部匹配记录？' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('删除全部').fill('删除全部');
  await dialog.getByRole('button', { name: '删除全部' }).click();

  await expect.poll(() => mock.deleteCalls.length).toBe(1);
  expectOnlyRouteTenant(lastCall(mock.deleteCalls), 5);
  expect(mock.unknown).toEqual([]);
});

test('只有租户条件时不能执行删除全部', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');

  await setTenantFilter(page, 9);
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => mock.listCalls.length).toBeGreaterThan(1);
  expectOnlyRouteTenant(lastCall(mock.listCalls), 5);

  const deleteAll = page.getByRole('button', { name: '删除全部', exact: true }).first();
  await expect(deleteAll).toBeDisabled();
  await expect(page.locator('.n-modal').filter({ hasText: '删除全部匹配记录？' })).toHaveCount(0);
  expect(mock.deleteCalls).toEqual([]);
  expect(mock.unknown).toEqual([]);
});

test('普通实体页保留自身 TenantId 搜索条件', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toContainText('演示行');

  await setTenantFilter(page, 9);
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => mock.demoCalls.length).toBeGreaterThan(1);
  expect(lastCall(mock.demoCalls).get('TenantId')).toBe('9');
  expect(lastCall(mock.demoCalls).get('tenantId')).toBeNull();
  expect(mock.unknown).toEqual([]);
});

test('普通实体页 URL tenantId 不覆盖 TenantId 筛选，列表/导出/删除保持原参数', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/Demo?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('演示行');

  await setTenantFilter(page, 9);
  await page.getByRole('button', { name: '搜索' }).click();
  await expect.poll(() => mock.demoCalls.length).toBeGreaterThan(1);
  expect(tenantParamEntries(lastCall(mock.demoCalls))).toEqual([['TenantId', '9']]);

  await page.getByRole('button', { name: '导出' }).click();
  await page.locator('.n-dropdown-option').filter({ hasText: '导出 CSV' }).click();
  await expect.poll(() => mock.demoExportCalls.length).toBe(1);
  expect(tenantParamEntries(lastCall(mock.demoExportCalls))).toEqual([['TenantId', '9']]);

  // 普通实体页的 TenantId 是有效业务筛选，可以直接删除全部
  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.n-modal').filter({ hasText: '删除全部匹配记录？' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('删除全部').fill('删除全部');
  await dialog.getByRole('button', { name: '删除全部' }).click();
  await expect.poll(() => mock.demoDeleteCalls.length).toBe(1);
  expect(tenantParamEntries(lastCall(mock.demoDeleteCalls))).toEqual([['TenantId', '9']]);
  expect(lastCall(mock.demoDeleteCalls).get('tenantId')).toBeNull();
  expect(mock.unknown).toEqual([]);
});

test('混合大小写成员路径仍执行租户作用域与 TenantId 清洗', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/tenantuser?tenantId=5');
  await expect(page.locator('.n-data-table-tbody')).toContainText('租户5成员A');
  expect(tenantParamEntries(lastCall(mock.listCalls))).toEqual([['tenantId', '5']]);
  expect(mock.listCalls.every((call) => tenantParamEntries(call.params).length === 1)).toBe(true);
  expect(mock.unknown).toEqual([]);
});

test('缺少 tenantId 时展示服务端明确错误并提供重试', async ({ page }) => {
  const mock = await installMockApi(page);
  await page.goto('/Admin/TenantUser');

  const alert = page.locator('.page-alert');
  await expect(alert).toContainText('请从租户列表的成员入口进入。');
  await expect(alert.getByRole('button', { name: '重试' })).toBeVisible();
  await expect(page.getByRole('button', { name: '删除全部', exact: true }).first()).toBeDisabled();
  expect(mock.listCalls.length).toBeGreaterThan(0);
  expect(mock.listCalls.at(-1)?.params.get('tenantId')).toBeNull();
  expect(mock.unknown).toEqual([]);
});
