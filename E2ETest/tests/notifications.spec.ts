import fs from 'node:fs';
import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import {
  apiDelete,
  apiGet,
  cleanupNotifications,
  createUser,
  loginAndSaveState,
  sendNotification,
} from './helpers';

const STATE_PATH = '.auth/e2e6-notify.json';
const prefix = `e2e6-${Date.now()}`;

let adminCtx: APIRequestContext;
let browserRef: Browser;
let userId = 0;
let userName = '';
let menuPermission: string | null = null;
let grantedPermission = false;

test.beforeAll(async ({ browser, playwright, baseURL }) => {
  browserRef = browser;
  adminCtx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });

  // 通知发送控制器为隐藏菜单，演示库可能缺少权限项；临时补上，用例结束后还原
  const menu = await apiGet(adminCtx, '/api/Admin/Menu/29');
  menuPermission = menu.permission ?? null;
  if (!String(menuPermission ?? '').includes('2#')) {
    const res = await adminCtx.put('/api/Admin/Menu/29', { data: { id: 29, permission: '2#添加' } });
    expect(res.ok()).toBeTruthy();
    grantedPermission = true;
  }

  userName = `${prefix}-user`;
  const user = await createUser(adminCtx, userName, 'E2E Notify');
  userId = Number(user.id);
  await loginAndSaveState(browser, userName, 'e2e6Pass!', STATE_PATH);
});

test.afterAll(async () => {
  await cleanupNotifications(adminCtx, prefix).catch(() => undefined);
  if (userId) await apiDelete(adminCtx, `/api/Admin/User/${userId}`);
  if (grantedPermission) {
    await adminCtx.put('/api/Admin/Menu/29', { data: { id: 29, permission: menuPermission ?? '' } });
  }
  await adminCtx.dispose();
  fs.rmSync(STATE_PATH, { force: true });
});

test.afterEach(async () => {
  await cleanupNotifications(adminCtx, prefix);
});

test.describe('通知铃铛与消息中心', () => {
  test('铃铛显示未读数、展开最近消息并可进入消息中心', async ({ playwright, baseURL }) => {
    const context = await browserRef.newContext({ baseURL, storageState: STATE_PATH, locale: 'zh-CN' });
    const page = await context.newPage();
    await page.request.post('/Notify/ReadAll');

    const title = `${prefix}-最近消息`;
    await sendNotification(adminCtx, userId, title, '铃铛最近消息内容');
    await page.goto('/home');

    const badge = page.locator('.n-badge-sup').first();
    await expect(badge).toHaveAttribute('title', '1');
    const bell = page.locator('.n-layout-header button[aria-label*="消息通知"]');
    await expect(bell).toHaveAttribute('aria-label', /未读 1 条/);

    await bell.click();
    const item = page.locator('.bell-item:visible').filter({ hasText: title }).first();
    await expect(item).toBeVisible();
    await expect(item).toContainText('铃铛最近消息内容');

    await page.locator('.bell-head:visible').getByText('查看全部', { exact: true }).first().click();
    await page.waitForURL('**/notify');
    await expect(page.locator('.notice-item').filter({ hasText: title })).toBeVisible();

    await context.close();
  });

  test('消息中心：关键字筛选、标记已读、全部已读与删除', async ({ playwright, baseURL }) => {
    const context = await browserRef.newContext({ baseURL, storageState: STATE_PATH, locale: 'zh-CN' });
    const page = await context.newPage();
    await page.request.post('/Notify/ReadAll');

    const titles = [`${prefix}-A`, `${prefix}-B`, `${prefix}-C`];
    for (const title of titles) await sendNotification(adminCtx, userId, title, `${title} 内容`);

    await page.goto('/notify');
    await page.getByPlaceholder('标题 / 内容关键字').fill(prefix);
    await page.getByRole('button', { name: '筛选' }).click();
    const rows = page.locator('.notice-item');
    await expect(rows).toHaveCount(3);
    // 消息中心会自动选中并标记首条为已读，因此以接口当前未读数为基准
    const initialCount = (await (await page.request.get('/Notify/Count')).json()).data.count;
    expect(initialCount).toBeGreaterThanOrEqual(1);
    expect(initialCount).toBeLessThanOrEqual(3);

    const unreadRow = page.locator('.notice-item.unread').first();
    await expect(unreadRow).toBeVisible();
    const unreadTitle = (await unreadRow.locator('.notice-title .text-ellipsis').innerText()).trim();
    const markedRow = rows.filter({ hasText: unreadTitle });
    await markedRow.getByText('标记已读', { exact: true }).click();
    await expect(markedRow).not.toHaveClass(/unread/);
    await expect
      .poll(async () => (await (await page.request.get('/Notify/Count')).json()).data.count)
      .toBe(initialCount - 1);

    const allRead = page.locator('.page-head').getByRole('button', { name: '全部已读' });
    await allRead.click();
    await expect(allRead).toBeDisabled();
    await expect
      .poll(async () => (await (await page.request.get('/Notify/Count')).json()).data.count)
      .toBe(0);

    const toDelete = rows.filter({ hasText: unreadTitle });
    await toDelete.getByText('删除', { exact: true }).click();
    const confirm = page.locator('.n-popconfirm').filter({ hasText: '确认删除该消息？' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '确认' }).click();
    await expect(rows.filter({ hasText: unreadTitle })).toHaveCount(0);
    await expect(rows).toHaveCount(2);

    await context.close();
  });
});
