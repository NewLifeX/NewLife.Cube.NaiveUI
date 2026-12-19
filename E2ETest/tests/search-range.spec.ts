import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiCreate, apiDelete } from './helpers';

const prefix = `e2e6-${Date.now()}`;
let ctx: APIRequestContext;
let createdId: string | number;

function day(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  const item = await apiCreate(ctx, '/api/Admin/Parameter', {
    Name: prefix,
    Category: prefix,
    Value: 'date-range',
    Kind: 0,
    Ex1: 0,
    Ex2: 0,
    Ex3: 0,
    Enable: true,
  });
  createdId = item.id;
});

test.afterAll(async () => {
  if (createdId) await apiDelete(ctx, `/api/Admin/Parameter/${createdId}`);
  await ctx.dispose();
});

test.describe('搜索区间控件', () => {
  test('日期区间按开始与结束筛选，无命中显示空状态', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    await expect(page.locator('.n-data-table')).toBeVisible();

    const start = page.getByPlaceholder('开始日期时间');
    const end = page.getByPlaceholder('结束日期时间');
    await expect(start).toHaveCount(1);
    await expect(end).toHaveCount(1);

    await start.fill(`${day(0)} 00:00:00`);
    await end.fill(`${day(0)} 23:59:59`);
    // Q 关键字字段已随新版元数据移除：配合仍下发的 Category 条件锁定本条记录
    await page.getByPlaceholder('请输入类别').first().fill(prefix);
    const todayRequest = page.waitForRequest(
      (request) => request.url().includes('/api/Admin/Parameter?') && request.url().includes('dtStart'),
      { timeout: 10_000 },
    );
    await page.getByRole('button', { name: '搜索' }).first().click();
    const url = new URL((await todayRequest).url());
    expect(url.searchParams.get('dtStart')).toBe(`${day(0)} 00:00:00`);
    expect(url.searchParams.get('dtEnd')).toBe(`${day(0)} 23:59:59`);
    await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(1);
    await expect(page.locator('.n-data-table')).toContainText(prefix);

    await start.fill(`${day(1)} 00:00:00`);
    await end.fill(`${day(1)} 23:59:59`);
    await page.getByRole('button', { name: '搜索' }).first().click();
    await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(0);
    await expect(page.locator('.n-data-table')).toContainText('无数据');
  });
});
