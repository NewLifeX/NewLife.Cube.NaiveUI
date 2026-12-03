import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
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
const createdUserIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const id of createdUserIds) await apiDelete(ctx, `/api/Admin/User/${id}`);
  await ctx.dispose();
});

test.describe('系统用户完整操作', () => {
  test('列表加载：用户表头与操作列', async ({ page }) => {
    await page.goto('/Admin/User');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: /^角色$/ })).toBeVisible();
    await expect(headers.filter({ hasText: '启用' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('表单校验：必填为空时拦截', async ({ page }) => {
    await page.goto('/Admin/User');
    await openAddModal(page);
    await submitModal(page);
    const alert = page.locator('.n-modal .n-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('名称不能为空');
    await expect(alert).toContainText('性别不能为空');
    await expect(alert).toContainText('登录次数不能为空');
    await expect(alert).toContainText('在线时间不能为空');
    await page.locator('.n-modal .n-card__footer').getByRole('button', { name: '取消' }).click();
  });

  test('新增、搜索、编辑与删除用户', async ({ page }) => {
    const name = uniqueName('e2e_user');
    const displayName = uniqueName('E2E用户');
    const newDisplayName = `${displayName}_改`;

    await page.goto('/Admin/User');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入密码').fill('e2e12345');
    await modal.getByPlaceholder('请输入昵称').fill(displayName);
    await selectModalOption(page, '请选择性别', '男');
    await selectModalOption(page, '请选择角色', '普通用户');
    await modal.getByPlaceholder('请输入登录次数').fill('0');
    const spanInputs = modal.locator('.field-timespan input');
    await spanInputs.nth(0).fill('0');
    await spanInputs.nth(1).fill('0');
    await spanInputs.nth(2).fill('0');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, name);
    // 名称列按后端 valueField 展示昵称，因此定位行用昵称
    const row = tableRows(page).filter({ hasText: displayName }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText(displayName);
    await expect(row).toContainText('普通用户');

    const list = await apiList(ctx, '/api/Admin/User', { q: name });
    expect(list.page.totalCount).toBe(1);
    const entity = list.data[0];
    createdUserIds.push(entity.id);
    expect(entity.name).toBe(name);
    expect(entity.roleId).toBe(3);

    // 编辑昵称
    await row.getByRole('button', { name: '编辑' }).click();
    await page.locator('.n-modal').last().getByPlaceholder('请输入昵称').fill(newDisplayName);
    await submitModal(page);
    await expectMessage(page, '编辑成功');
    await searchKeyword(page, name);
    await expect(tableRows(page).filter({ hasText: newDisplayName }).first()).toBeVisible();

    // 删除
    await tableRows(page).filter({ hasText: newDisplayName }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: newDisplayName })).toHaveCount(0);
  });
});
