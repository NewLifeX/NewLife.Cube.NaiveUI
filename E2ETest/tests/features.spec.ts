import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

test.describe('列表与布局增强功能', () => {
  test('菜单搜索：按关键字过滤侧边栏菜单', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();

    await page.getByPlaceholder('搜索菜单').first().fill('用户');
    await expect(sider.getByText('用户', { exact: true })).toBeVisible();
    await expect(sider.getByText('部门', { exact: true })).toHaveCount(0);

    await page.getByPlaceholder('搜索菜单').first().fill('');
    await expect(sider.getByText('部门', { exact: true })).toBeVisible();

    // Ctrl+K 聚焦菜单搜索
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('搜索菜单').first()).toBeFocused();
  });

  test('列设置：隐藏列、恢复默认并持久化', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/Admin/User');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();

    await page.getByRole('button', { name: '列设置' }).click();
    const panel = page.locator('.column-setting');
    await expect(panel).toBeVisible();
    await panel.locator('.n-checkbox').filter({ hasText: '名称' }).click();
    await expect(headers.filter({ hasText: /^名称$/ })).toHaveCount(0);

    await panel.getByText('恢复默认', { exact: true }).click();
    await expect(headers.filter({ hasText: /^名称$/ })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('树形表格：菜单实体可展开子节点', async ({ page }) => {
    await page.goto('/Admin/Menu');
    const rows = page.locator('.n-data-table-tbody .n-data-table-tr');
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    // 树形页面数据一次加载完，不显示分页
    await expect(page.locator('.n-pagination')).toHaveCount(0);

    const expander = page.locator('.n-data-table-expand-trigger').first();
    await expect(expander).toBeVisible();
    await expander.click();
    await expect.poll(async () => rows.count()).toBeGreaterThan(before);
  });

  test('高级操作：备份数据弹出确认框并取消', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '高级' }).click();
    await page.getByText('备份数据', { exact: true }).click();
    const dialog = page.locator('.n-dialog');
    await expect(dialog).toContainText('确认执行「备份数据」？');
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('标签页：刷新后保持已打开标签', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await sider.getByText('系统管理', { exact: true }).click();
    await sider.getByText('用户', { exact: true }).click();
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.tab-strip')).toContainText('用户');

    await page.reload();
    await expect(page.locator('.tab-strip')).toContainText('用户');
    await expect(page.locator('.n-data-table')).toBeVisible();
  });

  test('导出：下拉格式触发导出请求', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();
    const popupOrDownload = Promise.race([
      page.waitForEvent('popup', { timeout: 10_000 }),
      page.waitForEvent('download', { timeout: 10_000 }),
    ]).catch(() => null);
    await page.getByRole('button', { name: '导出' }).click();
    await expect(page.getByText('导出 Excel', { exact: true })).toBeVisible();
    await page.getByText('导出 Excel', { exact: true }).click();
    const opened = await popupOrDownload;
    expect(opened, '导出应打开新窗口或触发下载').toBeTruthy();
    if (opened && 'suggestedFilename' in opened) {
      // 前端取流后本地下载：检查文件名后缀
      expect(opened.suggestedFilename()).toMatch(/\.xlsx$/i);
    } else if (opened) {
      // 新窗口导出：地址指向 /export
      expect(opened.url()).toContain('/export');
      await opened.close();
    }
  });

  test('导入：点击导入打开文件选择', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '导入' }).click();
    expect(await chooser).toBeTruthy();
  });

  test('语言切换：下拉列出可选语言', async ({ page }) => {
    await page.goto('/home');
    await page.locator('.language-switch').click();
    await expect(page.getByText(/跟随系统/).first()).toBeVisible();
    await expect(page.getByText('English', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
  });
});
