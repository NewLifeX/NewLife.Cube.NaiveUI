import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

/**
 * 这些菜单页不是实体 CRUD / ConfigController 页面，当前元数据驱动皮肤无法渲染。
 * 用例验证“优雅降级”：显示友好提示、不泄露数据、不产生脚本错误。
 */
const unsupportedPages = [
  { path: '/School/Abc', name: 'Abc 普通控制器' },
  { path: '/Admin/File', name: '文件管理' },
  { path: '/Admin/Db', name: '数据库管理' },
  { path: '/Admin/Lov', name: '值集管理' },
  { path: '/Admin/NotificationSend', name: '发送通知' },
  { path: '/Cube/Widget', name: '工作台部件' },
];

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

  test('菜单首页 /Admin/Index 跳转到工作台', async ({ page }) => {
    await page.goto('/Admin/Index');
    await page.waitForURL('**/home');
    await expect(page.getByText('用户总数')).toBeVisible();
  });
});
