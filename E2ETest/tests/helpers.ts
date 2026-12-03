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

/** 按名称搜索（列表页顶部关键字搜索） */
export async function searchKeyword(page: Page, keyword: string) {
  await page.getByPlaceholder('请输入关键字').fill(keyword);
  await page.getByRole('button', { name: '搜索' }).click();
}

/** 重置搜索 */
export async function resetSearch(page: Page) {
  await page.getByRole('button', { name: '重置' }).click();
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

/** 创建测试班级，返回实体 */
export async function createClass(ctx: APIRequestContext, name: string) {
  return apiCreate(ctx, '/api/School/Class', { Name: name, Enable: true });
}

/** 创建测试学生，返回实体 */
export async function createStudent(ctx: APIRequestContext, name: string, classId = 0) {
  return apiCreate(ctx, '/api/School/Student', {
    Name: name,
    ClassId: classId,
    Sex: 1,
    Age: 18,
    Weight: 60.5,
    Amount: 100.5,
    Enable: true,
  });
}
