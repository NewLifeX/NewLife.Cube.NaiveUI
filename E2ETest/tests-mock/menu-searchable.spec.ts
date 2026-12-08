import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { expectNoOriginViolations, installOriginGuard } from '../mock-route-guard.ts';

/**
 * 菜单搜索排除 searchable=false。
 *
 * 全接口 mock，不启动 .NET 后端。验证：
 * - 显式 searchable=false 的菜单不出现在菜单搜索结果（名称/显示名/拼音/首字母均不命中）；
 * - 无关键字时这些菜单仍照常渲染，页头菜单匹配与路由仍可用；
 * - 未标记的隐藏菜单保持既有行为（不渲染、不参与搜索）。
 */

const MENUS = [
  {
    id: 1,
    name: 'System',
    displayName: '系统管理',
    parentId: 0,
    url: '',
    visible: true,
    pinYin: 'xitongguanli',
    initials: 'xtgl',
    children: [
      { id: 2, name: 'User', displayName: '用户', parentId: 1, url: '/Admin/User', visible: true, pinYin: 'yonghu', initials: 'yh', children: [] },
      {
        id: 3,
        name: 'TenantUser',
        displayName: '租户成员',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: true,
        searchable: false,
        remark: '仅限租户入口进入',
        pinYin: 'zuhuchengyuan',
        initials: 'zhcy',
        children: [],
      },
      { id: 4, name: 'Role', displayName: '角色', parentId: 1, url: '/Admin/Role', visible: true, searchable: true, pinYin: 'juese', initials: 'js', children: [] },
    ],
  },
  { id: 5, name: 'QuickMember', displayName: '快捷成员', parentId: 0, url: '/Quick/Member', visible: true, searchable: false, pinYin: 'kuaijiechengyuan', initials: 'kjcy', children: [] },
  { id: 6, name: 'HiddenPlain', displayName: '隐藏成员', parentId: 0, url: '/Hidden/Plain', visible: false, pinYin: 'yincangchengyuan', initials: 'ycc', children: [] },
  {
    id: 7,
    name: 'OpsCenter',
    displayName: '运维中心',
    parentId: 0,
    url: '',
    visible: true,
    pinYin: 'yunweizhongxin',
    initials: 'ywzx',
    children: [
      {
        id: 8,
        name: 'AuditGroup',
        displayName: '审计分组',
        parentId: 7,
        url: '',
        visible: true,
        searchable: false,
        pinYin: 'shenjifenzu',
        initials: 'sjfz',
        children: [{ id: 9, name: 'LogView', displayName: '日志查看', parentId: 8, url: '/Ops/Log', visible: true, pinYin: 'rizhichakan', initials: 'rzck', children: [] }],
      },
      { id: 10, name: 'Monitor', displayName: '监控', parentId: 7, url: '/Ops/Monitor', visible: true, pinYin: 'jiankong', initials: 'jk', children: [] },
    ],
  },
];

const META = {
  entity: { name: 'TenantUser', displayName: '租户成员', primaryKey: 'Id' },
  list: [
    { name: 'TenantName', displayName: '租户', typeName: 'String' },
    { name: 'UserName', displayName: '用户', typeName: 'String' },
  ],
  search: [{ name: 'q', displayName: '关键字', typeName: 'String', kind: 'keyword' }],
  addForm: [],
  editForm: [],
  detail: [],
  ui: {},
  setting: { enableNavbar: true, isReadOnly: true, enableAdd: false, enableEdit: false, enableDelete: false, enableToolbar: true },
};

function isApiPath(path: string): boolean {
  if (path.startsWith('/api/')) return true;
  return /^\/(Auth|Cube|Notify|Sso|Mfa|OAuth|Ai)\//.test(path);
}

async function json(route: Route, data: unknown, extra: Record<string, unknown> = {}): Promise<void> {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0, data, ...extra }) });
}

async function installMockApi(page: Page, context: BrowserContext, baseURL: string): Promise<string[]> {
  const unknown: string[] = [];
  await context.addCookies([{ name: 'token', value: 'mock-token', url: baseURL }]);
  const origin = new URL(baseURL).origin;
  installOriginGuard(page, origin);

  await page.route('**/*', async (route) => {
    // 非基址 origin 的请求交给 context 级守卫中止并记录
    if (new URL(route.request().url()).origin !== origin) return route.fallback();
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const lower = path.toLowerCase();
    const method = request.method();
    const isProfileXhr = path.toLowerCase() === '/api/admin/user/info';
    if (!isApiPath(path) && !isProfileXhr) return route.fallback();

    if (isProfileXhr) return json(route, { id: 1, name: 'user', displayName: '普通用户', roleName: '成员', online: true });
    if (method === 'GET' && path === '/Auth/Tenants') {
      return json(route, { enableTenant: false, currentTenantId: 0, isSystemAdmin: false, items: [] });
    }
    if (method === 'GET' && path === '/Auth/Info') {
      return json(route, { id: 1, name: 'user', displayName: '普通用户', roleName: '成员', online: true, permission: '', isSystemAdmin: false, enableTenant: false });
    }
    if (method === 'GET' && path === '/Cube/MenuTree') return json(route, MENUS);
    if (method === 'GET' && path === '/Cube/Site') return json(route, { name: 'Mock', features: {} });
    if (method === 'GET' && path === '/Cube/GetPageConfig') return json(route, null);
    if (method === 'GET' && path === '/Notify/Count') return json(route, { count: 0 });
    if (method === 'GET' && path === '/Notify/Recent') return json(route, []);
    if (method === 'GET' && path === '/Notify/Incremental') return json(route, []);
    if (method === 'POST' && path === '/Notify/StreamTicket') return json(route, { ticket: '' });
    if (path === '/Notify/Stream') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
    }
    if (method === 'GET' && lower === '/api/admin/tenantuser/meta') return json(route, META);
    if (method === 'GET' && lower === '/api/admin/tenantuser/charts') return json(route, []);
    if (method === 'GET' && lower === '/api/admin/tenantuser') {
      return json(route, [{ id: 1, tenantName: '租户5', userName: '成员A' }], { page: { totalCount: 1, pageIndex: 1, pageSize: 20 } });
    }

    unknown.push(`${method} ${path}`);
    return route.fulfill({ status: 599, contentType: 'text/plain', body: `unexpected ${method} ${path}` });
  });
  return unknown;
}

function sidebar(page: Page) {
  return page.locator('.n-layout-sider');
}

function menuItem(page: Page, text: string) {
  return sidebar(page).locator('.n-menu-item-content').filter({ hasText: text });
}

/** 等菜单加载完成再输入，与真实操作顺序一致（分组展开由关键字变化触发） */
async function openShell(page: Page, path = '/account/profile'): Promise<void> {
  await page.goto(path);
  await expect(menuItem(page, '快捷成员')).toBeVisible();
}

async function search(page: Page, keyword: string): Promise<void> {
  await sidebar(page).getByPlaceholder('搜索菜单').fill(keyword);
}

test.describe('菜单搜索 searchable=false', () => {
  test.afterEach(({ page }) => {
    expectNoOriginViolations(page);
  });
  test('显式 searchable=false 的菜单不会被任何搜索字段命中', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await openShell(page);
    await expect(sidebar(page).getByPlaceholder('搜索菜单')).toBeVisible();

    for (const keyword of ['成员', '租户成员', 'TenantUser', 'zuhuchengyuan', 'zhcy', '快捷', 'kjcy']) {
      await search(page, keyword);
      await expect(page.getByText('没有匹配的菜单')).toBeVisible();
      await expect(menuItem(page, '租户成员')).toHaveCount(0);
      await expect(menuItem(page, '快捷成员')).toHaveCount(0);
    }
    expect(unknown).toEqual([]);
  });

  test('隐藏且未标记的菜单保持既有行为：不渲染也不参与搜索', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await openShell(page);

    await search(page, '隐藏');
    await expect(page.getByText('没有匹配的菜单')).toBeVisible();
    await search(page, 'yincang');
    await expect(page.getByText('没有匹配的菜单')).toBeVisible();
    expect(unknown).toEqual([]);
  });

  test('可搜索菜单照常命中；目录命中的子树也不带出不可搜索节点', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await openShell(page);

    await search(page, 'yonghu');
    await expect(menuItem(page, '用户')).toBeVisible();
    await expect(menuItem(page, '角色')).toHaveCount(0);

    await search(page, '系统管理');
    await expect(menuItem(page, '用户')).toBeVisible();
    await expect(menuItem(page, '角色')).toBeVisible();
    await expect(menuItem(page, '租户成员')).toHaveCount(0);
    await expect(page.getByText('没有匹配的菜单')).toHaveCount(0);
    expect(unknown).toEqual([]);
  });

  test('清空关键字后 searchable=false 菜单照常渲染，隐藏菜单仍不渲染', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await openShell(page);

    await search(page, '成员');
    await expect(page.getByText('没有匹配的菜单')).toBeVisible();
    await search(page, '');
    await expect(menuItem(page, '快捷成员')).toBeVisible();
    await menuItem(page, '系统管理').click();
    await expect(menuItem(page, '租户成员')).toBeVisible();
    await expect(menuItem(page, '隐藏成员')).toHaveCount(0);
    expect(unknown).toEqual([]);
  });

  test('命中状态不穿过 searchable=false 的目录：A 命中不带回 B 与 C，除非 C 自身命中', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await openShell(page);

    await search(page, '运维中心');
    await expect(menuItem(page, '监控')).toBeVisible();
    await expect(menuItem(page, '审计分组')).toHaveCount(0);
    await expect(menuItem(page, '日志查看')).toHaveCount(0);

    await search(page, 'rizhi');
    await expect(menuItem(page, '日志查看')).toBeVisible();
    await expect(menuItem(page, '监控')).toHaveCount(0);

    await search(page, '审计');
    await expect(page.getByText('没有匹配的菜单')).toBeVisible();
    expect(unknown).toEqual([]);
  });

  test('searchable=false 的菜单仍用于页头匹配、面包屑与路由', async ({ page, context, baseURL }) => {
    const unknown = await installMockApi(page, context, baseURL!);
    await page.goto('/Admin/TenantUser?tenantId=5');

    await expect(page.locator('.list-page-title')).toHaveText('租户成员');
    await expect(page.locator('.list-page-remark')).toHaveText('仅限租户入口进入');
    await expect(page.locator('.n-breadcrumb')).toContainText('租户成员');
    await expect(page.locator('.n-data-table-tbody')).toContainText('成员A');
    expect(unknown).toEqual([]);
  });
});
