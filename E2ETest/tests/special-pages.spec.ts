import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

/**
 * 这些菜单页不是实体 CRUD / ConfigController 页面，元数据驱动皮肤无法渲染。
 * 用例验证“优雅降级”：显示友好提示、不泄露数据、不产生脚本错误。
 * 数据库、值集、文件、通知发送、工作台部件等专用页已由皮肤实现（见下方单独用例），不再属于降级范围。
 */
const unsupportedPages = [{ path: '/Demo/Unsupported', name: '未匹配元数据的普通控制器' }];

test.describe('专用页优雅降级', () => {
  for (const item of unsupportedPages) {
    test(`${item.name} ${item.path} 显示不支持提示`, async ({ page }) => {
      test.info().annotations.push({ type: 'known-limitation', description: '该页面尚未实现元数据驱动的 SPA 渲染' });
      const errors = collectPageErrors(page);
      await page.goto(item.path);
      await expect(page.getByText('页面暂不支持')).toBeVisible();
      await expect(page.locator('.n-data-table')).toHaveCount(0);
      expect(errors, errors.join('\n')).toEqual([]);
    });
  }

  test('数据库管理 /Admin/Db 渲染数据库概览与备份入口', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Admin/Db');
    await expect(page.getByRole('heading', { name: '数据库', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '备份', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '压缩数据库' })).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('值集管理 /Admin/Lov 渲染值集列表', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Admin/Lov');
    await expect(page.locator('.n-data-table')).toBeVisible();
    await expect(page.locator('.n-data-table-th').filter({ hasText: '值集编码' })).toBeVisible();
    await expect(page.getByText('页面暂不支持')).toHaveCount(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('文件管理 /Admin/File 打开专用页（H-05）', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Admin/File');
    await expect(page.getByRole('heading', { name: '文件管理' })).toBeVisible();
    await expect(page.getByText('页面暂不支持')).toHaveCount(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('工作台部件 /Cube/Widget 打开专用页（H-06）', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Cube/Widget');
    await expect(page.getByRole('heading', { name: '工作台部件', level: 2, exact: true })).toBeVisible();
    await expect(page.getByText('页面暂不支持')).toHaveCount(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('发送通知 /Admin/NotificationSend 打开专用页（H-06）', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Admin/NotificationSend');
    await expect(page.getByRole('heading', { name: '通知发送' })).toBeVisible();
    await expect(page.getByText('页面暂不支持')).toHaveCount(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('菜单首页 /Admin/Index 跳转到工作台', async ({ page }) => {
    await page.goto('/Admin/Index');
    await page.waitForURL('**/home');
    await expect(page.getByText('用户总数')).toBeVisible();
  });
});
