import { expect, test, type APIRequestContext } from '@playwright/test';
import { collectPageErrors, expectMessage } from './helpers';

let ctx: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  await ctx.dispose();
});

/** 单对象配置页（ConfigController，无列表，仅字段表单） */
const configPages: { path: string; name: string }[] = [
  { path: '/Admin/Cube', name: '魔方设置' },
  { path: '/Admin/Core', name: '核心设置' },
  { path: '/Admin/Star', name: '星尘设置' },
  { path: '/Admin/Sys', name: '系统设置' },
  { path: '/Admin/XCode', name: 'XCode设置' },
];

test.describe('配置页加载与保存', () => {
  for (const item of configPages) {
    test(`${item.name} ${item.path} 渲染配置表单`, async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto(item.path);
      await expect(page.locator('.n-form-item').first()).toBeVisible();
      await expect(page.getByRole('button', { name: '保存' })).toBeVisible();
      await expect(page.getByText('页面暂不支持')).toHaveCount(0);
      expect(errors, errors.join('\n')).toEqual([]);
    });
  }

  /**
   * 原演示配置页 /School/TestConfig 随薄宿主移除，改用后端真实单对象配置 /Admin/XCode。
   * 说明：/Admin/SmsConfig 与 /Admin/MailConfig 是配置实体（EntityController，列表 + 配置行），
   * 不是 ConfigController 单对象页；单对象页仅 Cube/Core/Star/Sys/XCode。取最安全的慢 SQL 阈值做读写校验。
   * 字段名依据 /api/Admin/XCode/meta：TraceSQLTime（慢SQL阈值（毫秒））。
   */
  test('XCode 配置：修改、保存、重置与还原', async ({ page }) => {
    const before = await (await ctx.get('/api/Admin/XCode')).json();
    const original = before.data.traceSQLTime as number;
    const next = original === 1500 ? 1600 : 1500;

    try {
      await page.goto('/Admin/XCode');
      const input = page.getByPlaceholder('请输入慢SQL阈值（毫秒）').first();
      await expect(input).toHaveValue(String(original));

      await input.fill(String(next));
      await page.getByRole('button', { name: '保存' }).click();
      await expectMessage(page, '配置已保存');

      const after = await (await ctx.get('/api/Admin/XCode')).json();
      expect(after.data.traceSQLTime).toBe(next);

      // 重置只丢弃未保存修改，回到已保存的值
      await input.fill(String(original));
      await page.locator('.config-card').getByRole('button', { name: '重置' }).click();
      const dialog = page.locator('.n-dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: '重置' }).click();
      await expect(input).toHaveValue(String(next));
    } finally {
      const current = await (await ctx.get('/api/Admin/XCode')).json();
      if (current.data.traceSQLTime !== original) {
        current.data.traceSQLTime = original;
        const put = await ctx.put('/api/Admin/XCode', { data: current.data });
        expect(put.ok(), `PUT /api/Admin/XCode HTTP ${put.status()}`).toBeTruthy();
      }
    }
  });
});
