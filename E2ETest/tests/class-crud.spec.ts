import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
  apiList,
  createCronJob,
  expectMessage,
  openAddModal,
  searchKeyword,
  submitModal,
  tableRows,
  uniqueName,
} from './helpers';

let ctx: APIRequestContext;
const createdJobIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const id of createdJobIds) await apiDelete(ctx, `/api/Cube/CronJob/${id}`);
  await ctx.dispose();
});

/**
 * 原演示实体班级 /School/Class 随薄宿主移除，这里改用后端真实存在的定时作业 /Cube/CronJob。
 * 该实体同样具备“自定义链接列（作业日志/日志）+ AJAX 操作列（马上执行）”，可原样覆盖列表与 CRUD 场景。
 * 字段名依据 /api/Cube/CronJob/meta：Name（必填）、DisplayName、Cron。
 */
test.describe('定时作业实体完整操作', () => {
  test('列表加载：自定义列与操作列存在', async ({ page }) => {
    await page.goto('/Cube/CronJob');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '编号' })).toBeVisible();
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: 'Cron表达式' })).toBeVisible();
    // 自定义虚拟列（url 模板）
    await expect(headers.filter({ hasText: '作业日志' })).toBeVisible();
    await expect(headers.filter({ hasText: /^日志/ })).toBeVisible();
    // AJAX 操作列（dataAction）
    await expect(headers.filter({ hasText: '马上执行' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('新增、搜索、编辑、详情与删除全流程', async ({ page }) => {
    const name = uniqueName('E2E作业');
    const displayName = uniqueName('E2E作业显示');
    const newName = uniqueName('E2E作业编辑');

    await page.goto('/Cube/CronJob');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入显示名').fill(displayName);
    // CronEditor 已是“模板 + 六段 + 原始表达式”控件，不再有单一占位符输入框
    await modal.locator('.cron-raw input').fill('0 0 3 * * ?');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    // 搜索并落库校验
    await searchKeyword(page, name);
    const row = tableRows(page).filter({ hasText: name }).first();
    await expect(row).toBeVisible();
    const list = await apiList(ctx, '/api/Cube/CronJob', { q: name });
    expect(list.page.totalCount).toBe(1);
    const entity = list.data[0];
    createdJobIds.push(entity.id);
    expect(entity.name).toBe(name);
    expect(entity.displayName).toBe(displayName);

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
    await expect(detail).toContainText(displayName);
    await detail.locator('.n-card-header__close').click();

    // 删除
    await tableRows(page).filter({ hasText: newName }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(0);
  });

  test('批量删除：勾选后删除', async ({ page }) => {
    const a = await createCronJob(ctx, uniqueName('E2E作业批A'));
    const b = await createCronJob(ctx, uniqueName('E2E作业批B'));
    createdJobIds.push(a.id, b.id);

    await page.goto('/Cube/CronJob');
    await searchKeyword(page, 'E2E作业批');
    const rows = tableRows(page).filter({ hasText: 'E2E作业批' });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) await row.locator('.n-checkbox').click();
    await page.getByRole('button', { name: '批量删除' }).first().click();
    await page.locator('.n-dialog').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '操作成功');
    await expect(tableRows(page).filter({ hasText: 'E2E作业批' })).toHaveCount(0);
  });
});
