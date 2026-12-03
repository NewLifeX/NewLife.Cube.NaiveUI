import { expect, test, type APIRequestContext } from '@playwright/test';
import { collectPageErrors, expectMessage } from './helpers';

let ctx: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  await ctx.dispose();
});

const configPages = [
  { path: '/School/TestConfig', name: '测试配置' },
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

  test('测试配置：修改、保存、重置与还原', async ({ page }) => {
    const before = await (await ctx.get('/api/School/TestConfig')).json();
    const original = before.data.rpcPort as number;
    const next = original === 1882 ? 1889 : 1882;

    try {
      await page.goto('/School/TestConfig');
      const input = page.getByPlaceholder('请输入RPC服务端口').first();
      await input.fill(String(next));
      await page.getByRole('button', { name: '保存' }).click();
      await expectMessage(page, '保存成功');

      const after = await (await ctx.get('/api/School/TestConfig')).json();
      expect(after.data.rpcPort).toBe(next);

      // 重置只丢弃未保存修改
      await input.fill(String(original));
      await page.getByRole('button', { name: '重置' }).click();
      await expect(input).toHaveValue(String(next));
    } finally {
      const current = await (await ctx.get('/api/School/TestConfig')).json();
      if (current.data.rpcPort !== original) {
        current.data.rpcPort = original;
        await ctx.put('/api/School/TestConfig', { data: current.data });
      }
    }
  });
});
