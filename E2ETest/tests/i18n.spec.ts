import { expect, test } from '@playwright/test';

test.describe('多语言即时切换', () => {
  test('切换英文后 html lang、侧栏与列头同步变化', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');

    await page.locator('.language-switch').click();
    const english = page.locator('.n-dropdown-option:visible').filter({ hasText: 'English' }).first();
    await expect(english).toBeVisible();
    await english.click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    // 一级区域名由后端菜单原样下发（当前后台未翻译 Admin），展开后子菜单与字段名应切换为英文
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();
    await sider.getByText('系统管理', { exact: true }).click();
    await expect(sider.getByText('User', { exact: true })).toBeVisible();
    await expect(sider.getByText('用户', { exact: true })).toHaveCount(0);

    await page.goto('/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();
    await expect(page.locator('.n-data-table-th[data-col-key="Name"]')).toContainText('Name');
    await expect(page.locator('.n-data-table-th[data-col-key="Name"]')).not.toContainText('名称');
    await expect(page.getByRole('button', { name: 'Search' }).first()).toBeVisible();
  });
});
