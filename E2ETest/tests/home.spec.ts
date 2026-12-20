import { expect, test, type APIRequestContext } from '@playwright/test';
import { collectPageErrors } from './helpers';

let ctx: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  await ctx.post('/api/Admin/Index/ResetWidgetLayout');
});

test.afterAll(async () => {
  await ctx.post('/api/Admin/Index/ResetWidgetLayout');
  await ctx.dispose();
});

test.describe('首页工作台', () => {
  test('工作台加载 KPI、卡片且无脚本错误', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 2 })).toContainText('管理员');
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.getByText('今日登录', { exact: true })).toBeVisible();
    await expect(page.getByText('性能监控')).toBeVisible();
    await expect(page.getByText('系统信息')).toBeVisible();
    await expect(page.getByText('登录与在线')).toBeVisible();
    await expect(page.getByText('个人信息')).toBeVisible();
    await expect(page.getByText('快捷入口')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('刷新按钮可重新加载工作台', async ({ page }) => {
    await page.goto('/home');
    await page.locator('.banner').getByRole('button', { name: '刷新', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2 })).toContainText('管理员');
    await expect(page.getByText('用户总数')).toBeVisible();
  });

  test('KPI 卡片可跳转到对应页面', async ({ page }) => {
    await page.goto('/home');
    await page.getByText('用户总数').click();
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();
  });

  test('布局编辑：隐藏、保存、恢复与重置', async ({ page }) => {
    await page.goto('/home');

    // 隐藏“个人信息”卡片并保存
    await page.getByRole('button', { name: '编辑布局' }).click();
    const profile = page.locator('[data-widget="Profile"]');
    await expect(profile).toBeVisible();
    await profile.getByRole('button', { name: '隐藏' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();

    // 刷新后保持隐藏
    await page.reload();
    await expect(page.locator('[data-widget="Profile"]')).toHaveCount(0);
    await expect(page.getByText('用户总数')).toBeVisible();

    // 恢复卡片并保存
    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByText('个人信息（点击恢复）').click();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-widget="Profile"]')).toBeVisible();

    // 重置布局，恢复默认
    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-widget="Profile"]')).toBeVisible();
  });
});
