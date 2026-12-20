import { expect, test } from '@playwright/test';
import { expectMessage, uniqueName } from './helpers';

test.describe('个人资料与安全设置', () => {
  test('用户菜单进入个人资料并可保存昵称', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('button', { name: /管理员/ }).click();
    await page.locator('.n-dropdown-option').filter({ hasText: '个人资料' }).click();
    await page.waitForURL('**/account/profile');

    const card = page.locator('.profile-card');
    await expect(card).toBeVisible();
    const nickInput = card.locator('.n-form-item').filter({ hasText: '昵称' }).locator('input');
    await expect(nickInput).toBeVisible();
    // 等资料加载完成再读原值，避免把空值当成原昵称
    await expect(nickInput).not.toHaveValue('');
    const original = await nickInput.inputValue();

    const next = uniqueName('昵称');
    await nickInput.fill(next);
    const firstSaved = page.waitForResponse(
      (response) => response.url().includes('/Admin/User/Info') && response.request().method() === 'POST',
    );
    await card.getByRole('button', { name: '保存' }).click();
    expect((await firstSaved).ok()).toBeTruthy();
    await expectMessage(page, '资料已保存');

    // 还原昵称，避免影响其它用例
    await nickInput.fill(original);
    const restored = page.waitForResponse(
      (response) => response.url().includes('/Admin/User/Info') && response.request().method() === 'POST',
    );
    await card.getByRole('button', { name: '保存' }).click();
    expect((await restored).ok()).toBeTruthy();
    await expectMessage(page, '资料已保存');
  });

  test('安全设置：修改密码前端校验拦截', async ({ page }) => {
    await page.goto('/account/security');
    // 页面顶部 UserNav 也含“账号安全”，这里只断言卡片标题
    await expect(page.getByText('账号安全', { exact: true }).first()).toBeVisible();
    await expect(page.locator('.n-card-header__main').filter({ hasText: '修改密码' })).toBeVisible();

    const passwordCard = page.locator('.n-card').filter({ hasText: '修改密码' });
    const inputs = passwordCard.locator('input[type="password"]');
    // 普通登录要求旧密码，先验证空旧密码被拦截
    await inputs.nth(1).fill('123456');
    await inputs.nth(2).fill('123456');
    await passwordCard.getByRole('button', { name: '修改密码' }).click();
    await expect(passwordCard.locator('.n-alert')).toContainText(/旧密码|原密码/);

    await inputs.nth(0).fill('e2e-old-password');
    await inputs.nth(1).fill('123');
    await inputs.nth(2).fill('123');
    await passwordCard.getByRole('button', { name: '修改密码' }).click();
    await expect(passwordCard.locator('.n-alert')).toContainText(/密码不符合要求|密码不少于/);

    await inputs.nth(1).fill('123456');
    await inputs.nth(2).fill('654321');
    await passwordCard.getByRole('button', { name: '修改密码' }).click();
    await expect(passwordCard.locator('.n-alert')).toContainText('两次密码输入不一致');
  });

  test('错误页：403 无权限提示', async ({ page }) => {
    await page.goto('/403');
    await expect(page.getByText('没有访问权限')).toBeVisible();
    await expect(page.getByRole('button', { name: '返回首页' })).toBeVisible();

    // 未匹配到实体元数据的路径给出友好降级，而不是白屏
    await page.goto('/no-such-page-for-e2e');
    await expect(page.getByText('页面暂不支持')).toBeVisible();
  });
});
