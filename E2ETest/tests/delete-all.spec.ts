import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiCreate, apiDelete, apiList } from './helpers';

const prefix = `e2e6-${Date.now()}`;
let ctx: APIRequestContext;
const createdIds: Array<string | number> = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  for (const suffix of ['a', 'b']) {
    const item = await apiCreate(ctx, '/api/Admin/Parameter', {
      Name: `${prefix}-${suffix}`,
      Category: prefix,
      Value: 'delete-all',
      Kind: 0,
      Ex1: 0,
      Ex2: 0,
      Ex3: 0,
      Enable: true,
    });
    createdIds.push(item.id);
  }
});

test.afterAll(async () => {
  for (const id of createdIds) await apiDelete(ctx, `/api/Admin/Parameter/${id}`);
  await ctx.dispose();
});

test.describe('按查询条件删除全部', () => {
  test('无条件时禁用，带条件时展示确认文案并校验确认词', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    await expect(page.locator('.n-data-table')).toBeVisible();

    const deleteAll = page.getByRole('button', { name: '删除全部' });
    await expect(deleteAll).toBeDisabled();

    // 新元数据不再提供 Q；按仍下发的 Category 条件删除（条件摘要显示 Category）
    await page.getByPlaceholder('请输入类别').first().fill(prefix);
    await page.getByRole('button', { name: '搜索' }).first().click();
    await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(2);
    await expect(deleteAll).toBeEnabled();

    await deleteAll.click();
    const modal = page.locator('.n-modal').filter({ hasText: '删除全部匹配记录？' });
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('将删除当前查询条件匹配的记录，此操作不可恢复。');
    await expect(modal).toContainText('筛选条件');
    await expect(modal).toContainText(`Category = ${prefix}`);
    await expect(modal).toContainText('共 2 行');
    await expect(modal).toContainText('输入“删除全部”以确认');

    const confirm = modal.getByRole('button', { name: '删除全部' });
    await expect(confirm).toBeDisabled();
    await modal.locator('input').fill('删除');
    await expect(confirm).toBeDisabled();
    await modal.locator('input').fill('删除全部');
    await expect(confirm).toBeEnabled();

    await modal.getByRole('button', { name: '取消' }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(2);
  });

  test('后端拒绝无条件删除全部', async () => {
    const res = await ctx.delete('/api/Admin/Parameter');
    const json = await res.json();
    expect(res.ok()).toBeTruthy();
    expect(json.code).not.toBe(0);
    expect(String(json.message)).toContain('未指定删除条件');
    const list = await apiList(ctx, '/api/Admin/Parameter', { q: prefix });
    expect(list.data).toHaveLength(2);
  });
});
