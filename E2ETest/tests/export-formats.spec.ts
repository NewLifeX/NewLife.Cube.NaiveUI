import fs from 'node:fs';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiCreate, apiDelete, BASE_URL } from './helpers';

const prefix = `e2e6-${Date.now()}`;
let ctx: APIRequestContext;
let createdId: string | number;

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  const item = await apiCreate(ctx, '/api/Admin/Parameter', {
    Name: prefix,
    Category: prefix,
    Value: 'export-all',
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

test.describe('全格式导出', () => {
  const formats = [
    { key: 'Excel', label: '导出 Excel', ext: 'xlsx' },
    { key: 'Csv', label: '导出 CSV', ext: 'csv' },
    { key: 'Json', label: '导出 JSON', ext: 'json' },
    { key: 'Xml', label: '导出 XML', ext: 'xml' },
    { key: 'Zip', label: '导出 Zip', ext: 'zip' },
  ];

  for (const format of formats) {
    test(`导出 ${format.key} 真实下载且地址携带查询条件`, async ({ page }) => {
      await page.goto('/Admin/Parameter');
      await expect(page.locator('.n-data-table')).toBeVisible();
      // 新元数据不再提供 Q；导出条件使用仍下发的 Category 筛选
      await page.getByPlaceholder('请输入类别').first().fill(prefix);
      await page.getByRole('button', { name: '搜索' }).first().click();
      await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(1);

      await page.getByRole('button', { name: '导出' }).click();
      await expect(page.getByText(format.label, { exact: true })).toBeVisible();

      const requestPromise = page.waitForRequest(
        (request) => request.url().includes('/api/Admin/Parameter/export') && request.url().includes(`format=${format.key}`),
        { timeout: 20_000 },
      );
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByText(format.label, { exact: true }).click();
      const [request, download] = await Promise.all([requestPromise, downloadPromise]);

      const url = new URL(request.url());
      expect(url.origin).toBe(new URL(BASE_URL).origin);
      expect(url.pathname).toBe('/api/Admin/Parameter/export');
      expect(url.searchParams.get('format')).toBe(format.key);
      expect(url.searchParams.get('Category')).toBe(prefix);
      expect(download.suggestedFilename().toLowerCase()).toContain(`.${format.ext}`);

      const file = await download.path();
      const body = fs.readFileSync(file);
      expect(body.length).toBeGreaterThan(0);
      if (format.key === 'Excel' || format.key === 'Zip') {
        expect(body.subarray(0, 2).toString('latin1')).toBe('PK');
      } else {
        expect(body.toString('utf8')).toContain(prefix);
      }
    });
  }
});
