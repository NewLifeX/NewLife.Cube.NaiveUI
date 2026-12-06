import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

/**
 * SPA-34 用户/大基数关联表单控件（itemType=user）。
 *
 * 前端服务由 playwright.mock.config.ts 启动，后端接口全部在浏览器侧拦截；
 * 任何未登记的接口返回 599 并记录，用例结束断言为空，避免“未知请求被静默放过”。
 */

const ADD_FORM = [
  { name: 'Name', displayName: '名称', typeName: 'String', required: true },
  // 普通用户关联：非空数值键（metadata 无 nullable）
  { name: 'UserId', displayName: '用户', typeName: 'Int32', itemType: 'user' },
];

const NULLABLE_ADD_FORM = [
  { name: 'Name', displayName: '名称', typeName: 'String', required: true },
  // 普通用户关联：可空数值键（后端 nullable=true）
  { name: 'UserId', displayName: '用户', typeName: 'Int32', itemType: 'user', nullable: true },
];

const EDIT_FORM = [
  { name: 'Name', displayName: '名称', typeName: 'String', required: true },
  { name: 'UserId', displayName: '用户', typeName: 'Int32', itemType: 'user' },
  // Map 虚拟关联：显示名指向关联键，表单值读写 OwnerId，提交也必须是 OwnerId
  {
    name: 'OwnerName',
    displayName: '负责人',
    typeName: 'String',
    mapField: 'OwnerId',
    mapTypeName: 'Int32',
    itemType: 'user',
    // 真实契约：Map 展示名常标只读，但数值关联键仍可编辑
    readOnly: true,
    required: true,
  },
  { name: 'AuditUser', displayName: '审核人', typeName: 'Int32', itemType: 'user', readOnly: true },
  // 关联键类型未下发（无 mapTypeName）：无法安全判定可编辑，保持只读
  {
    name: 'OwnerNameUnknown',
    displayName: '未知负责人',
    typeName: 'String',
    mapField: 'OwnerId2',
    itemType: 'user',
    readOnly: true,
  },
];

const OPTIONAL_EDIT_FORM = EDIT_FORM.map((field) =>
  field.name === 'OwnerName' ? { ...field, required: false } : field,
);

const META = {
  entity: { name: 'Demo', displayName: '演示', primaryKey: 'Id' },
  list: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true },
    { name: 'Name', displayName: '名称', typeName: 'String' },
    { name: 'UserId', displayName: '用户', typeName: 'Int32' },
  ],
  addForm: ADD_FORM,
  editForm: EDIT_FORM,
  detail: [],
  search: [],
  ui: {},
};

const OPTIONAL_META = { ...META, editForm: OPTIONAL_EDIT_FORM };

const CONFIG_META = {
  entity: { name: 'DemoConfig', displayName: '演示配置' },
  setting: {},
  // 配置页无 list；ConfigController 会把所有字段 nullable 置 true，且字段为 virtual
  form: [
    {
      name: 'UserId',
      displayName: '默认用户',
      typeName: 'Int32',
      itemType: 'user',
      nullable: true,
      virtual: true,
      required: false,
    },
  ],
};

// 后端投影默认小驼峰，且映射列会补关联键 ownerId
const LIST_ROWS = [{ id: 1, name: '行一', userId: 3, ownerId: 42 }];
const DETAIL = { id: 1, name: '行一', userId: 3, ownerId: 42 };

const USERS = [
  { Id: 5, Code: 'zs', Name: 'zhangsan', DisplayName: '张三' },
  { Id: 6, Code: 'ls', Name: 'lisi', DisplayName: '李四' },
];

interface Calls {
  add: Record<string, unknown>[];
  update: Record<string, unknown>[];
  unknown: string[];
}

type UserSearchHandler = (key: string, route: Route) => Promise<void> | void;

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

interface MockOptions {
  detail?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  /** 列表接口返回：数组=列表页；对象=配置页单对象 */
  listData?: unknown;
}

async function installMockApi(
  page: Page,
  userSearch: UserSearchHandler,
  options: MockOptions = {},
): Promise<Calls> {
  const detail = options.detail ?? DETAIL;
  const meta = options.meta ?? META;
  const listData = options.listData ?? LIST_ROWS;
  const calls: Calls = { add: [], update: [], unknown: [] };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    if (!isApiPath(path)) return route.fallback();

    if (method === 'GET' && path === '/Auth/Info') {
      return json(route, { name: 'admin', displayName: '管理员', isSystemAdmin: true, permission: '', online: true });
    }
    if (method === 'GET' && path === '/Cube/MenuTree') {
      return json(route, [{ id: 1, name: 'Demo', displayName: '演示', url: '/Admin/Demo', parentId: 0, visible: true, children: [] }]);
    }
    if (method === 'GET' && path === '/Cube/Site') return json(route, { name: 'Mock', features: {} });
    if (method === 'GET' && path === '/Cube/GetPageConfig') return json(route, null);
    if (method === 'GET' && path === '/Notify/Count') return json(route, { count: 0 });
    if (method === 'GET' && path === '/Notify/Recent') return json(route, []);
    if (method === 'GET' && path === '/Notify/Incremental') return json(route, []);
    if (method === 'POST' && path === '/Notify/StreamTicket') return json(route, { ticket: '' });
    if (path === '/Notify/Stream') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
    }
    if (method === 'GET' && path === '/api/Admin/Demo/meta') return json(route, meta);
    if (method === 'GET' && path === '/api/Admin/Demo/charts') return json(route, []);
    if (method === 'GET' && path === '/api/Admin/Demo/1') return json(route, detail);
    if (method === 'GET' && path === '/api/Admin/Demo') {
      if (Array.isArray(listData)) {
        return json(route, listData, { page: { totalCount: listData.length, pageIndex: 1, pageSize: 20 } });
      }
      return json(route, listData);
    }
    if (method === 'POST' && path === '/api/Admin/Demo') {
      calls.add.push(request.postDataJSON());
      return json(route, 1);
    }
    if (method === 'PUT' && path === '/api/Admin/Demo') {
      calls.update.push(request.postDataJSON());
      return json(route, listData);
    }
    if (method === 'PUT' && path === '/api/Admin/Demo/1') {
      calls.update.push(request.postDataJSON());
      return json(route, 1);
    }
    if (method === 'GET' && path === '/Cube/UserSearch') {
      return userSearch(url.searchParams.get('key') ?? '', route);
    }

    calls.unknown.push(`${method} ${path}`);
    return route.fulfill({ status: 599, contentType: 'text/plain', body: `unexpected ${method} ${path}` });
  });
  return calls;
}

function formItem(modal: Locator, label: string): Locator {
  return modal.locator('.n-form-item').filter({ hasText: label }).first();
}

async function openAdd(page: Page): Promise<Locator> {
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.getByRole('button', { name: '新增' }).first().click();
  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  return modal;
}

async function selectUser(page: Page, modal: Locator, label: string, keyword: string, optionText: string): Promise<Locator> {
  const item = formItem(modal, label);
  const selection = item.locator('.n-base-selection');
  await selection.click();
  await item.locator('input.n-base-selection-input').fill(keyword);
  const option = page.locator('.n-base-select-option').filter({ hasText: optionText }).first();
  await expect(option).toBeVisible();
  await option.click();
  await expect(selection).toContainText(optionText);
  return item;
}

async function clearUser(item: Locator): Promise<void> {
  const selection = item.locator('.n-base-selection');
  await selection.hover();
  const clear = selection.locator('.n-base-clear__clear');
  await expect(clear).toBeVisible();
  await clear.click();
}

async function fillName(modal: Locator, value: string): Promise<void> {
  await modal.getByPlaceholder('请输入名称').fill(value);
}

async function submit(modal: Locator): Promise<void> {
  await modal.locator('.n-card__footer .n-button--primary-type').click();
}

test('选择用户后提交用户编号，只读用户字段不可编辑', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS));
  const modal = await openAdd(page);

  await selectUser(page, modal, '用户', '张', '张三');
  await fillName(modal, '测试行');
  await submit(modal);

  await expect.poll(() => calls.add.length).toBe(1);
  expect(calls.add[0].UserId).toBe(5);
  expect(calls.add[0].Name).toBe('测试行');
  expect(calls.unknown).toEqual([]);
});

test('非空用户键清空被拒绝并显式提示，提交保持原编号', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS));
  const modal = await openAdd(page);

  const item = await selectUser(page, modal, '用户', '张', '张三');
  await clearUser(item);
  await expect(item.locator('.field-clear-notice')).toContainText('该用户关联键不可为空，不能清空');
  // 拒绝清空：模型保持原值，不会提交猜测的 0 或省略键
  await expect(item.locator('.n-base-selection')).toContainText('张三');

  await fillName(modal, '保持行');
  await submit(modal);
  await expect.poll(() => calls.add.length).toBe(1);
  expect(calls.add[0].UserId).toBe(5);
  expect(calls.unknown).toEqual([]);
});

test('可空普通用户键清空时提交 null，真正清空', async ({ page }) => {
  const nullableMeta = { ...META, addForm: NULLABLE_ADD_FORM };
  const calls = await installMockApi(page, (_key, route) => json(route, USERS), { meta: nullableMeta });
  const modal = await openAdd(page);

  const item = await selectUser(page, modal, '用户', '张', '张三');
  await clearUser(item);
  await expect(item.locator('.n-base-selection')).not.toContainText('张三');

  await fillName(modal, '清空行');
  await submit(modal);

  await expect.poll(() => calls.add.length).toBe(1);
  expect(calls.add[0].UserId).toBeNull();
  expect(calls.unknown).toEqual([]);
});

test('搜索失败明确提示并可重试，不伪装为空结果', async ({ page }) => {
  let attempts = 0;
  const calls = await installMockApi(page, async (_key, route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 500, message: 'boom' }) });
      return;
    }
    await json(route, USERS);
  });
  const modal = await openAdd(page);
  const item = formItem(modal, '用户');

  // 首屏加载失败：选择器上方直接给出错误与重试
  await expect(item.locator('.user-search-error')).toBeVisible();
  await expect(item.locator('.user-search-error')).toContainText('用户搜索失败');

  // 打开下拉时显示同一错误，不能伪装成“暂无数据”
  await item.locator('.n-base-selection').click();
  await expect(page.locator('.n-base-select-menu__empty')).toContainText('用户搜索失败');

  await page.keyboard.press('Escape');
  await item.getByRole('button', { name: '重试' }).click();
  await item.locator('.n-base-selection').click();
  await expect(page.locator('.n-base-select-option').filter({ hasText: '张三' })).toBeVisible();
  expect(calls.unknown).toEqual([]);
});

test('旧请求晚到不覆盖新输入的结果', async ({ page }) => {
  const calls = await installMockApi(page, async (key, route) => {
    if (key === 'a') {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await json(route, [{ Id: 101, Code: 'a', Name: 'auser', DisplayName: '阿A' }]);
      return;
    }
    if (key === 'b') {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await json(route, [{ Id: 102, Code: 'b', Name: 'buser', DisplayName: 'B用户' }]);
      return;
    }
    await json(route, []);
  });
  const modal = await openAdd(page);
  const item = formItem(modal, '用户');
  const input = item.locator('input.n-base-selection-input');
  await item.locator('.n-base-selection').click();

  await input.fill('a');
  await page.waitForTimeout(400);
  await input.fill('b');
  await page.waitForTimeout(900);

  await expect(page.locator('.n-base-select-option').filter({ hasText: 'B用户' })).toBeVisible();
  await expect(page.locator('.n-base-select-option').filter({ hasText: '阿A' })).toHaveCount(0);
  expect(calls.unknown).toEqual([]);
});

test('Map 用户字段 readOnly 仍可编辑，提交关联编号而不是显示名', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS));
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();

  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  const owner = formItem(modal, '负责人');
  const selection = owner.locator('.n-base-selection');
  // 展示名 readOnly 不阻断数值关联键编辑（后端 IsEditableFormField 语义）
  await expect(selection).not.toHaveClass(/n-base-selection--disabled/);
  await expect(selection).toContainText('#42');
  // 关联键可空性未下发：清空被拒绝并提示，模型保持原值
  await clearUser(owner);
  await expect(owner.locator('.field-clear-notice')).toContainText('关联键可空性未下发');
  await expect(selection).toContainText('#42');

  await selectUser(page, modal, '负责人', '李', '李四');
  await submit(modal);

  await expect.poll(() => calls.update.length).toBe(1);
  expect(calls.update[0].OwnerId).toBe(6);
  expect(calls.update[0].OwnerName).toBeUndefined();
  expect(calls.unknown).toEqual([]);
});

test('Map 关联键清空被拒绝时提交保持原编号，不猜测 null/0', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS));
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();

  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  const owner = formItem(modal, '负责人');
  await clearUser(owner);
  await expect(owner.locator('.field-clear-notice')).toContainText('关联键可空性未下发');

  await submit(modal);
  await expect.poll(() => calls.update.length).toBe(1);
  // 不提交 null/0/''，仍提交原关联编号
  expect(calls.update[0].OwnerId).toBe(42);
  expect(calls.update[0].OwnerId).not.toBeNull();
  expect(calls.update[0].OwnerId).not.toBe(0);
  expect(calls.unknown).toEqual([]);
});

test('普通可空用户字段初值 0 未触碰时原样提交 0', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS), {
    meta: OPTIONAL_META,
    detail: { id: 1, name: '行一', userId: 0, ownerId: 42 },
  });
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();

  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  // 0 不是有效用户编号，控件显示为空，但模型未变，提交必须保持 0
  await expect(formItem(modal, '用户').locator('.n-base-selection')).not.toContainText('#0');
  await submit(modal);

  await expect.poll(() => calls.update.length).toBe(1);
  expect(calls.update[0].UserId).toBe(0);
  expect(calls.update[0].UserId).not.toBeNull();
  expect(calls.unknown).toEqual([]);
});

test('映射字段初始 null 且非必填时，未触碰可正常保存', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS), {
    meta: OPTIONAL_META,
    detail: { id: 1, name: '行一', userId: 3, ownerId: null },
  });
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();

  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  const owner = formItem(modal, '负责人');
  await expect(owner.locator('.field-clear-notice')).toHaveCount(0);
  await submit(modal);

  await expect.poll(() => calls.update.length).toBe(1);
  // 未触碰的 null 不参与提交，后端部分更新保留 nil；不能被误转成 0
  expect('OwnerId' in calls.update[0]).toBe(false);
  expect(calls.unknown).toEqual([]);
});

test('配置页 nullable=true 不能作为清空依据，未触碰保存保持原值', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS), {
    meta: CONFIG_META,
    listData: { userId: 7 },
  });
  await page.goto('/Admin/Demo');
  const card = page.locator('.config-card');
  await expect(card).toBeVisible();
  const item = formItem(card, '默认用户');
  const selection = item.locator('.n-base-selection');
  await expect(selection).toContainText('#7');

  // 未触碰保存：原值 7，不能因 nullable=true 变成 null
  await page.getByRole('button', { name: '保存' }).first().click();
  await expect.poll(() => calls.update.length).toBe(1);
  expect(calls.update[0].UserId).toBe(7);
  expect(calls.update[0].UserId).not.toBeNull();

  // 配置对象整对象绑定，且 nullable 来自 ConfigController，不能据此清空
  await clearUser(item);
  await expect(item.locator('.field-clear-notice')).toContainText('配置对象整体提交');
  await expect(selection).toContainText('#7');
  expect(calls.unknown).toEqual([]);
});

test('输入新搜索词后旧建议立即失效，不能被选中', async ({ page }) => {
  const calls = await installMockApi(page, async (key, route) => {
    if (key === 'b') {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await json(route, [{ Id: 6, Code: 'ls', Name: 'lisi', DisplayName: '李四' }]);
      return;
    }
    await json(route, [{ Id: 5, Code: 'zs', Name: 'zhangsan', DisplayName: '张三' }]);
  });
  const modal = await openAdd(page);
  const item = formItem(modal, '用户');
  const input = item.locator('input.n-base-selection-input');
  await item.locator('.n-base-selection').click();
  await expect(page.locator('.n-base-select-option').filter({ hasText: '张三' })).toBeVisible();

  await input.fill('b');
  // 新词请求返回前，上一轮建议必须立即不可选
  await expect(page.locator('.n-base-select-option').filter({ hasText: '张三' })).not.toBeVisible();
  await expect(page.locator('.n-base-select-option').filter({ hasText: '李四' })).toBeVisible();
  expect(calls.unknown).toEqual([]);
});
test('映射关联键无值时必填校验阻止保存，普通只读用户字段禁用', async ({ page }) => {
  const calls = await installMockApi(page, (_key, route) => json(route, USERS), {
    detail: { id: 1, name: '行一', userId: 3, ownerId: null },
  });
  await page.goto('/Admin/Demo');
  await expect(page.locator('.n-data-table-tbody')).toBeVisible();
  await page.locator('.n-data-table-tbody .n-data-table-tr').first().getByRole('button', { name: '编辑' }).click();

  const modal = page.locator('.n-modal').last();
  await expect(modal).toBeVisible();
  // 普通只读用户字段（无 mapField）仍按只读渲染
  await expect(formItem(modal, '审核人').locator('.n-base-selection')).toHaveClass(/n-base-selection--disabled/);
  // 关联键类型未下发时不做推断，保持只读
  await expect(formItem(modal, '未知负责人').locator('.n-base-selection')).toHaveClass(/n-base-selection--disabled/);
  // 普通字段初值来自详情的小驼峰关联键
  await expect(formItem(modal, '用户').locator('.n-base-selection')).toContainText('#3');

  const owner = formItem(modal, '负责人');
  await expect(owner.locator('.n-base-selection')).not.toContainText('#');
  await submit(modal);

  await expect(modal.locator('.n-form-item-feedback__line', { hasText: '负责人不能为空' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(calls.update).toHaveLength(0);
  expect(calls.unknown).toEqual([]);
});
