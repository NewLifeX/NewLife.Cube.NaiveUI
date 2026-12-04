import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import {
  apiDelete,
  apiGet,
  apiList,
  expectMessage,
  openAddModal,
  searchKeyword,
  selectModalOption,
  submitModal,
  tableRows,
  uniqueName,
} from './helpers';

let ctx: APIRequestContext;
const createdIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const id of createdIds) await apiDelete(ctx, `/api/Admin/Parameter/${id}`);
  await ctx.dispose();
});

/**
 * 原演示实体 /Test/TestField 随薄宿主移除，改用现有后端实体覆盖字段控件：
 * - 用户 /Admin/User：text、password、枚举 select、映射下拉、多选、mail、mobile、switch、date、area、image、html
 * - 字典参数 /Admin/Parameter：textarea、映射下拉、select、int/decimal/double 数值
 * - 访问规则 /Admin/AccessRule：TimeSpan 时长、select、number
 * - 菜单 /Admin/Menu：url、markdown、select
 * - 定时作业 /Cube/CronJob：markdown、datetime
 * 薄宿主现有实体中不存在 color / icon / json / file / link / lov / time / code 这几类 ItemType 字段，
 * 因此这些控件无法覆盖；待后续补充演示实体再扩展，当前不做空断言。
 */

/** 按表单标签精确定位表单项（避免“角色”误匹配“角色组”；必填项标签会附带 * 号） */
function formItem(page: Page, modal: Locator, label: string) {
  return modal
    .locator('.n-form-item')
    .filter({ has: page.locator('.n-form-item-label', { hasText: new RegExp(`^${label}\\s*\\*?$`) }) })
    .first();
}

test.describe('字段控件渲染覆盖', () => {
  test('用户列表：字段列与操作列完整', async ({ page }) => {
    await page.goto('/Admin/User');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: '昵称' })).toBeVisible();
    await expect(headers.filter({ hasText: '邮件' })).toBeVisible();
    await expect(headers.filter({ hasText: '手机' })).toBeVisible();
    await expect(headers.filter({ hasText: '启用' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('用户表单：文本/密码/枚举/映射/多选/邮件/手机/开关/日期/地区/图片/富文本', async ({ page }) => {
    await page.goto('/Admin/User');
    const modal = await openAddModal(page);

    await expect(formItem(page, modal, '名称').locator('input[placeholder="请输入名称"]')).toBeVisible();
    await expect(formItem(page, modal, '密码').locator('input[type="password"]')).toBeVisible();
    await expect(formItem(page, modal, '性别').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '角色').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '角色组').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '邮件').locator('input[placeholder="请输入邮件"]')).toBeVisible();
    await expect(formItem(page, modal, '手机').locator('input[placeholder="请输入手机"]')).toBeVisible();
    await expect(formItem(page, modal, '邮箱验证').locator('.n-switch')).toBeVisible();
    await expect(formItem(page, modal, '年龄').locator('.n-input-number')).toBeVisible();
    await expect(formItem(page, modal, '生日').locator('.n-date-picker')).toBeVisible();
    await expect(formItem(page, modal, '头像').locator('.upload-field')).toBeVisible();
    await expect(formItem(page, modal, '备注').locator('.rich-text-field textarea')).toBeVisible();
    // area4：四级地区级联
    await expect(formItem(page, modal, '地区').locator('.field-area .n-base-selection')).toHaveCount(4);

    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('字典参数表单：多行文本/映射下拉/枚举下拉/数值', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    const modal = await openAddModal(page);

    await expect(formItem(page, modal, '长数值').locator('textarea')).toBeVisible();
    await expect(formItem(page, modal, '用户').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '种类').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '扩展1').locator('.n-input-number')).toBeVisible();
    await expect(formItem(page, modal, '扩展2').locator('.n-input-number')).toBeVisible();
    await expect(formItem(page, modal, '扩展3').locator('.n-input-number')).toBeVisible();

    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('访问规则表单：时长/枚举下拉/数值', async ({ page }) => {
    await page.goto('/Admin/AccessRule');
    const modal = await openAddModal(page);

    await expect(formItem(page, modal, '限流时间').locator('.field-timespan .n-input-number')).toHaveCount(3);
    await expect(formItem(page, modal, '动作').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '限流维度').locator('.n-base-selection')).toBeVisible();
    await expect(formItem(page, modal, '限流次数').locator('.n-input-number')).toBeVisible();

    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('菜单表单：网址/Markdown/下拉', async ({ page }) => {
    await page.goto('/Admin/Menu');
    const modal = await openAddModal(page);

    await expect(formItem(page, modal, '链接').locator('input[type="url"]')).toBeVisible();
    await expect(formItem(page, modal, '备注').locator('.rich-text-field textarea')).toBeVisible();
    await expect(formItem(page, modal, '父编号').locator('.n-base-selection')).toBeVisible();

    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('定时作业表单：Markdown/日期时间', async ({ page }) => {
    await page.goto('/Cube/CronJob');
    const modal = await openAddModal(page);

    await expect(formItem(page, modal, '内容').locator('.rich-text-field textarea')).toBeVisible();
    await expect(formItem(page, modal, '最后时间').locator('.n-date-picker')).toBeVisible();
    await expect(formItem(page, modal, '下一次时间').locator('.n-date-picker')).toBeVisible();

    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });
});

test.describe('多类型字段落库与校验', () => {
  test('新增：多字段值提交后按类型落库', async ({ page }) => {
    const name = uniqueName('E2E多字段');
    const category = uniqueName('E2E多字段类别');

    await page.goto('/Admin/Parameter');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入类别').fill(category);
    await modal.getByPlaceholder('请输入数值').fill('v-123');
    await modal.getByPlaceholder('请输入长数值').fill('第一行\n第二行\n第三行');
    await selectModalOption(page, '请选择种类', '普通');
    await modal.getByPlaceholder('请输入扩展1').fill('321');
    await modal.getByPlaceholder('请输入扩展2').fill('12.3456');
    await modal.getByPlaceholder('请输入扩展3').fill('6.5');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, name);
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);

    const list = await apiList(ctx, '/api/Admin/Parameter', { q: name });
    expect(list.page.totalCount).toBe(1);
    const row = list.data[0];
    createdIds.push(row.id);
    expect(row.name).toBe(name);
    expect(row.category).toBe(category);
    expect(row.value).toBe('v-123');
    expect(row.kind).toBe(0);
    // 扩展字段与长文本不在列表投影中，按主键读取详情校验
    const entity = await apiGet(ctx, `/api/Admin/Parameter/${row.id}`);
    expect(entity.longValue).toContain('第二行');
    expect(entity.ex1).toBe(321);
    expect(entity.ex2).toBe(12.3456);
    expect(entity.ex3).toBe(6.5);
  });

  test('表单校验：必填项为空时拦截提交', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    await openAddModal(page);
    await submitModal(page);
    const alert = page.locator('.n-modal .n-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('名称不能为空');
    await expect(alert).toContainText('种类不能为空');
    await expect(alert).toContainText('扩展3不能为空');
    await page.locator('.n-modal .n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('编辑、详情与删除：多字段实体完整流程', async ({ page }) => {
    const name = uniqueName('E2E多字段编辑');
    const category = uniqueName('E2E多字段类别');
    const newName = uniqueName('E2E多字段已编辑');

    await page.goto('/Admin/Parameter');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入类别').fill(category);
    await modal.getByPlaceholder('请输入数值').fill('100');
    await selectModalOption(page, '请选择种类', '整数');
    await modal.getByPlaceholder('请输入扩展1').fill('1');
    await modal.getByPlaceholder('请输入扩展2').fill('2');
    await modal.getByPlaceholder('请输入扩展3').fill('3');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, name);
    const row = tableRows(page).filter({ hasText: name }).first();
    await expect(row).toBeVisible();
    const list = await apiList(ctx, '/api/Admin/Parameter', { q: name });
    expect(list.page.totalCount).toBe(1);
    createdIds.push(list.data[0].id);

    // 编辑
    await row.getByRole('button', { name: '编辑' }).click();
    await page.locator('.n-modal').last().getByPlaceholder('请输入名称').fill(newName);
    await submitModal(page);
    await expectMessage(page, '编辑成功');
    await searchKeyword(page, newName);
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(1);

    // 详情
    await tableRows(page).filter({ hasText: newName }).first().getByRole('button', { name: '详情' }).click();
    const detail = page.locator('.n-modal').filter({ has: page.locator('.n-card-header__main', { hasText: '详情' }) });
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(newName);
    await expect(detail).toContainText(category);
    await detail.locator('.n-card-header__close').click();

    // 删除
    await tableRows(page).filter({ hasText: newName }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(0);

    const after = await apiList(ctx, '/api/Admin/Parameter', { q: newName });
    expect(after.page.totalCount).toBe(0);
  });
});
