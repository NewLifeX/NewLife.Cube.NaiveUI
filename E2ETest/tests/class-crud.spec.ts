import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
  apiList,
  createClass,
  expectMessage,
  openAddModal,
  searchKeyword,
  submitModal,
  tableRows,
  uniqueName,
} from './helpers';

let ctx: APIRequestContext;
const createdClassIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const id of createdClassIds) await apiDelete(ctx, `/api/School/Class/${id}`);
  await ctx.dispose();
});

test.describe('班级实体完整操作', () => {
  test('列表加载：自定义列与操作列存在', async ({ page }) => {
    await page.goto('/School/Class');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '编号' })).toBeVisible();
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: 'AJAX操作请求' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('新增、搜索、编辑、详情与删除全流程', async ({ page }) => {
    const name = uniqueName('E2E班级');
    const newName = uniqueName('E2E班级编辑');

    await page.goto('/School/Class');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入设备型号').fill('E2E-MODEL');
    await modal.getByPlaceholder('请输入备注').fill('E2E 班级备注');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    // 搜索并落库校验
    await searchKeyword(page, name);
    const row = tableRows(page).filter({ hasText: name }).first();
    await expect(row).toBeVisible();
    const list = await apiList(ctx, '/api/School/Class', { q: name });
    expect(list.page.totalCount).toBe(1);
    const entity = list.data[0];
    createdClassIds.push(entity.id);

    // 编辑
    await row.getByRole('button', { name: '编辑' }).click();
    await expect(page.locator('.n-card-header__main').filter({ hasText: '编辑' })).toBeVisible();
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
    await expect(detail).toContainText('E2E-MODEL');
    await detail.locator('.n-card-header__close').click();

    // 删除
    await tableRows(page).filter({ hasText: newName }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(0);
  });

  test('批量删除：勾选后删除', async ({ page }) => {
    const a = await createClass(ctx, uniqueName('E2E班批A'));
    const b = await createClass(ctx, uniqueName('E2E班批B'));
    createdClassIds.push(a.id, b.id);

    await page.goto('/School/Class');
    await searchKeyword(page, 'E2E班批');
    const rows = tableRows(page).filter({ hasText: 'E2E班批' });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) await row.locator('.n-checkbox').click();
    await page.getByRole('button', { name: '批量删除' }).click();
    await page.locator('.n-dialog').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '批量删除成功');
  });
});
