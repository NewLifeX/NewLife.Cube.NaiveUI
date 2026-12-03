import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiCreate, apiDelete, uniqueName } from './helpers';

let adminCtx: APIRequestContext;
let lowUser: { id: number; name: string; password: string };

test.beforeAll(async ({ playwright, baseURL }) => {
  adminCtx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  const name = uniqueName('e2e_low');
  const password = 'e2e12345';
  lowUser = await apiCreate(adminCtx, '/api/Admin/User', {
    Name: name,
    Password: password,
    DisplayName: 'E2E低权限',
    Sex: 1,
    Enable: true,
    Logins: 0,
    OnlineTime: 0,
    RoleId: 3, // 普通用户
  });
  lowUser.password = password;
});

test.afterAll(async () => {
  if (lowUser?.id) await apiDelete(adminCtx, `/api/Admin/User/${lowUser.id}`);
  await adminCtx.dispose();
});

test.describe('权限拦截', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('低权限用户菜单受限且直接访问实体页被拒', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('请输入用户名').fill(lowUser.name);
    await page.getByPlaceholder('请输入密码').fill(lowUser.password);
    await page.getByRole('button', { name: '登录' }).click();
    await page.waitForURL('**/home');

    // 菜单只保留有权限的系统管理分组，不出现教务系统
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();
    await expect(sider.getByText('教务系统', { exact: true })).toHaveCount(0);

    // 直接访问学生页：接口 403，页面给出无权限提示且不展示数据
    await page.goto('/School/Student');
    await expect(page.getByText('没有查看权限')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toHaveCount(0);
  });
});
