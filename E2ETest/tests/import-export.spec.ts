import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE_URL } from './helpers';
import { buildZip } from './zip';

/** 列表数据行（Naive 渲染为 tbody > tr） */
const ROW = '.n-data-table-tbody .n-data-table-tr';

test.describe('导入导出（Zip）', () => {
  const LIST_PATH = '/Admin/User';
  let importedUserId: number | undefined;

  test.afterEach(async ({ request }) => {
    if (importedUserId == null) return;
    await request.delete(`/api/Admin/User/${importedUserId}`).catch(() => undefined);
    importedUserId = undefined;
  });

  test('导出 Zip 触发 zip 下载且导出地址为同源单斜杠', async ({ page }) => {
    await page.goto(LIST_PATH);
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: '导出' }).click();
    await expect(page.getByText('导出 Zip', { exact: true })).toBeVisible();

    const reqPromise = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20_000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
    await page.getByText('导出 Zip', { exact: true }).click();
    const [req, download] = await Promise.all([reqPromise, downloadPromise]);

    expect(download.suggestedFilename()).toMatch(/\.zip$/i);

    // 导出地址必须是同源单斜杠路径：//Admin/User 会被浏览器解析成主机名 http://admin/User
    const url = new URL(req.url());
    expect(url.origin).toBe(new URL(BASE_URL).origin);
    expect(url.pathname.startsWith('//')).toBe(false);
    expect(url.pathname).toBe('/api/Admin/User/export');
    expect(url.searchParams.get('format')).toBe('Zip');

    // 内容校验：真实 Zip 以 PK 开头，避免后端错误页被当成文件下载
    const file = await download.path();
    expect(fs.readFileSync(file).subarray(0, 2).toString('latin1')).toBe('PK');
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    await page.goto(LIST_PATH);
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 30_000 });

    const name = `e2e-zip-${Date.now()}`;
    // 显式主键，避免导入 Merge 命中已有行
    const id = 9_500_000 + (Date.now() % 90_000);
    importedUserId = id;
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;

    // 页面有两个隐藏 file input（导入 / 工具栏自定义上传），按 accept 精确定位导入框
    await page.locator('input.hidden-input[accept*=".zip"]').setInputFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: buildZip([{ name: 'users.csv', content: csv }]),
    });

    // C-07：Zip 自动解包导入，结果弹窗给出成功计数
    const dialog = page.locator('.n-modal').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByText('成功', { exact: true })).toBeVisible();
    const success = Number(await dialog.locator('.summary-item.success b').innerText());
    expect(success).toBeGreaterThanOrEqual(1);
    await dialog.getByRole('button', { name: '关闭' }).click();

    // 落库校验：按用户名查询接口能查到导入行
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    expect(JSON.stringify(await res.json())).toContain('Zip导入');
  });
});
