import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:7121';

/** 生成带唯一后缀的测试数据名称，避免与真实数据冲突 */
export function uniqueName(prefix = 'E2E') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 收集页面异常。
 * 忽略“Failed to load resource”，可选的图表/辅助接口在部分页面本来就可能不存在。
 */
export function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (text.includes('Failed to load resource')) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/** 等待 Naive 全局消息出现 */
export async function expectMessage(page: Page, text: string | RegExp) {
  const message = page.locator('.n-message').filter({ hasText: text }).first();
  await expect(message).toBeVisible();
}

/** 打开新增弹窗并返回弹窗定位器 */
export async function openAddModal(page: Page) {
  await page.getByRole('button', { name: '新增' }).first().click();
  return page.locator('.n-modal').last();
}

/** 在弹窗内按占位符填写文本 */
export async function fillModalInput(page: Page, placeholder: string, value: string) {
  await page.locator('.n-modal').last().getByPlaceholder(placeholder).fill(value);
}

/** 选择弹窗内的下拉项（Naive 下拉无原生 placeholder，按占位文本定位选择器） */
export async function selectModalOption(page: Page, placeholder: string, optionText: string) {
  const modal = page.locator('.n-modal').last();
  const trigger = modal.locator('.n-base-selection').filter({ hasText: placeholder }).first();
  await trigger.click();
  const option = page.locator('.n-base-select-option:visible').filter({ hasText: optionText }).first();
  await page.waitForTimeout(200);
  if (!(await option.isVisible().catch(() => false))) {
    await trigger.click();
    await page.waitForTimeout(200);
  }
  await option.click();
}

/** 提交弹窗（确定按钮） */
export async function submitModal(page: Page) {
  await page.locator('.n-modal').last().locator('.n-card__footer .n-button--primary-type').click();
}

/** 取消弹窗 */
export async function cancelModal(page: Page) {
  await page.locator('.n-modal').last().locator('.n-card__footer button:has-text("取消")').click();
}

/**
 * 定位“刚创建”的记录。
 *
 * 新版后端元数据不再下发 Q/keyword 搜索字段（例如 /api/Admin/User/meta 的 search 只含
 * RoleId、DepartmentId、Sex、Online、Enable、UserId、AreaId、dtStart），前端不得恢复旧 Q。
 * 实体列表默认按编号倒序，刚创建的记录位于第一页顶部，调用方直接按文本从表格定位即可；这里只等列表稳定。
 */
export async function searchKeyword(page: Page, keyword: string) {
  void keyword;
  await page.waitForLoadState('networkidle').catch(() => {});
}

/** 重置搜索 */
export async function resetSearch(page: Page) {
  await page.getByRole('button', { name: '重置' }).first().click();
}

/** 返回表格数据行（Naive 渲染为 tbody > tr） */
export function tableRows(page: Page) {
  return page.locator('.n-data-table-tbody .n-data-table-tr');
}

/** 通过 API 创建数据，要求返回 code=0 */
export async function apiCreate(ctx: APIRequestContext, path: string, data: Record<string, unknown>) {
  const res = await ctx.post(path, { data });
  expect(res.ok(), `POST ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `POST ${path}: ${JSON.stringify(json)}`).toBe(0);
  return json.data;
}

/** 通过 API 查询单个实体 */
export async function apiGet(ctx: APIRequestContext, path: string) {
  const res = await ctx.get(path);
  expect(res.ok(), `GET ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `GET ${path}: ${JSON.stringify(json)}`).toBe(0);
  return json.data;
}

/** 通过 API 删除数据（容忍已不存在） */
export async function apiDelete(ctx: APIRequestContext, path: string) {
  const res = await ctx.delete(path);
  return res.ok();
}

/** 通过 API 查询列表 */
export async function apiList(ctx: APIRequestContext, path: string, params: Record<string, unknown> = {}) {
  const res = await ctx.get(path, { params: { pageIndex: 0, pageSize: 100, ...params } });
  expect(res.ok(), `GET ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `GET ${path}: ${JSON.stringify(json)}`).toBe(0);
  return json;
}

/** 通过 API 新增用户（默认游客角色），返回实体 */
export async function createUser(ctx: APIRequestContext, name: string, displayName = name, roleId = 4) {
  return apiCreate(ctx, '/api/Admin/User', {
    Name: name,
    DisplayName: displayName,
    Password: 'e2e6Pass!',
    Enable: true,
    RoleId: roleId,
  });
}

/** 通过管理员接口发送一条站内信 */
export async function sendNotification(ctx: APIRequestContext, userId: number, title: string, content: string) {
  return apiCreate(ctx, '/api/Admin/NotificationSend/Send', {
    Title: title,
    Content: content,
    Category: 'Business',
    Level: 'Info',
    UserIds: [userId],
    Channels: ['InApp'],
  });
}

/** 按标题关键字清理站内信（软删除），返回清理数量 */
export async function cleanupNotifications(ctx: APIRequestContext, keyword: string) {
  const list = await apiList(ctx, '/api/Admin/NotificationRecord', { q: keyword, pageSize: 500 });
  const matched = (list.data ?? []).filter((item: { title?: string; content?: string; bizId?: string }) => {
    const text = `${item.title ?? ''} ${item.content ?? ''} ${item.bizId ?? ''}`;
    return text.includes(keyword);
  });
  for (const item of matched) {
    await ctx.post('/Notify/Delete', { data: { id: item.id } });
  }
  return matched.length;
}

/** 使用界面登录并保存会话状态，供隔离账号的用例复用 */
export async function loginAndSaveState(
  browser: import('@playwright/test').Browser,
  username: string,
  password: string,
  path: string,
  baseURL = BASE_URL,
) {
  const context = await browser.newContext({ baseURL, locale: 'zh-CN', storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(username);
  await page.getByPlaceholder('请输入密码').fill(password);
  await page.getByRole('button', { name: '登录' }).click();
  await page.waitForURL('**/home');
  await page.locator('.n-layout-header').first().waitFor();
  await context.storageState({ path });
  await context.close();
}

/** 创建测试字典参数，返回实体。必填：Name/Kind/Ex1/Ex2/Ex3（字段名取自 /api/Admin/Parameter/meta） */
export async function createParameter(ctx: APIRequestContext, name: string, category = 'E2E') {
  return apiCreate(ctx, '/api/Admin/Parameter', {
    Name: name,
    Category: category,
    Value: 'e2e-value',
    Kind: 0,
    Ex1: 0,
    Ex2: 0,
    Ex3: 0,
    Enable: true,
  });
}

/** 创建测试定时作业，返回实体。必填仅 Name（字段名取自 /api/Cube/CronJob/meta） */
export async function createCronJob(ctx: APIRequestContext, name: string) {
  return apiCreate(ctx, '/api/Cube/CronJob', {
    Name: name,
    DisplayName: `${name}_显示`,
    Cron: '0 0 3 * * ?',
    Enable: false,
    EnableLog: false,
  });
}
