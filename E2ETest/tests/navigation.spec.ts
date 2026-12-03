import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

test.describe('导航与布局交互', () => {
  test('侧边栏菜单可展开并跳转到实体页面', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('教务系统', { exact: true })).toBeVisible();

    await sider.getByText('教务系统', { exact: true }).click();
    await sider.getByText('学生', { exact: true }).click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.n-data-table')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('多标签页可打开、切换与关闭', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await sider.getByText('教务系统', { exact: true }).click();
    await sider.getByText('学生', { exact: true }).click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.tab-strip')).toBeVisible();

    await sider.getByText('班级', { exact: true }).click();
    await page.waitForURL('**/School/Class');
    const tabs = page.locator('.tab-strip .n-tabs-tab');
    await expect(tabs).toHaveCount(3); // 首页 + 学生 + 班级

    // 关闭当前标签回到上一个
    await tabs.filter({ hasText: '班级' }).locator('.n-tabs-tab__close').click();
    await page.waitForURL('**/School/Student');

    // 关闭全部回到首页
    await page.getByRole('button', { name: '更多' }).click();
    await page.getByText('关闭全部', { exact: true }).click();
    await page.waitForURL('**/home');
    await expect(page.getByText('用户总数')).toBeVisible();
  });

  test('深色模式切换生效并可还原', async ({ page }) => {
    await page.goto('/home');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: '深色主题' }).click();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: '浅色主题' }).click();
    await expect(root).toHaveAttribute('data-theme', 'light');
  });

  test('侧边栏折叠与展开', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider).toBeVisible();
    await expect(sider).not.toHaveClass(/n-layout-sider--collapsed/);
    await page.locator('.n-layout-header button').first().click();
    await expect(sider).toHaveClass(/n-layout-sider--collapsed/);
    await page.locator('.n-layout-header button').first().click();
    await expect(sider).not.toHaveClass(/n-layout-sider--collapsed/);
  });

  test('面包屑显示首页与当前页面', async ({ page }) => {
    await page.goto('/School/Student');
    const breadcrumb = page.locator('.n-breadcrumb');
    await expect(breadcrumb).toContainText('首页');
    await expect(breadcrumb).toContainText('学生');
  });
});
