import { expect, test } from '@playwright/test';

test.describe('开发模式维护操作', () => {
  test('备份并导出、还原备份、清空数据表均需二次确认，取消后不执行', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();

    await page.getByRole('button', { name: '高级' }).click();
    const options = page.locator('.n-dropdown-menu:visible .n-dropdown-option');
    await expect(options).toHaveText(['备份数据', '备份并导出', '还原备份', '清空数据表']);
    await page.keyboard.press('Escape');

    const cases = [
      { label: '备份并导出', content: '确认执行「备份并导出」？' },
      { label: '还原备份', content: '确认执行「还原备份」？' },
      { label: '清空数据表', content: '将清空当前实体全部数据，且不可恢复，确认继续？' },
    ];

    for (const item of cases) {
      await page.getByRole('button', { name: '高级' }).click();
      const option = page.locator('.n-dropdown-menu:visible .n-dropdown-option').filter({ hasText: item.label }).first();
      await option.click();
      const dialog = page.locator('.n-dialog').filter({ hasText: item.label });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(item.content);
      await expect(dialog.getByRole('button', { name: '确定' })).toBeVisible();
      await dialog.getByRole('button', { name: '取消' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.n-data-table')).toBeVisible();
    }
  });
});
