import fs from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiDelete, apiList } from './helpers';

/**
 * 《皮肤功能清单》§6.4「手工冒烟」全链路自动化：
 * 登录 → 工作台 → 列表 → 表单 → 导出 → 消息中心 → 个人中心/安全中心 → 主题/语言 → 退出。
 *
 * 用一次真实用户旅程把人工冒烟路径串起来，每步都校验接口数据或请求参数，
 * 而不是只确认元素可见。
 */
test.use({ storageState: { cookies: [], origins: [] } });

const name = `journey-${Date.now()}`;
const username = process.env.ADMIN_USER || 'admin';
const password = process.env.ADMIN_PASS || 'admin';
let adminCtx: APIRequestContext;
let createdUserId: string | number | null = null;

async function login(page: Page, account = username, secret = password) {
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(account);
  await page.getByPlaceholder('请输入密码').fill(secret);
  await page.getByRole('button', { name: '登录' }).click();
}

/** 读取列表分页“共 N 条”里的总数 */
async function shownTotal(page: Page) {
  const text = await page.locator('.n-pagination').first().innerText();
  const matched = /共\s*([\d,]+)\s*条/.exec(text);
  expect(matched, `分页未给出总数：${text.replace(/\n/g, ' ')}`).toBeTruthy();
  return Number(matched![1].replace(/,/g, ''));
}

test.beforeAll(async ({ playwright, baseURL }) => {
  adminCtx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  if (!adminCtx) return;
  if (createdUserId) {
    await apiDelete(adminCtx, `/api/Admin/User/${createdUserId}`);
  } else {
    // 用例中断时兜底按唯一名称清理，绝不触碰演示库既有数据
    const list = await apiList(adminCtx, '/api/Admin/User', { q: name });
    for (const row of list.data ?? []) {
      if (row.name === name) await apiDelete(adminCtx, `/api/Admin/User/${row.id}`);
    }
  }
  await adminCtx.dispose();
});

test.describe('手工冒烟全链路', () => {
  test('登录 → 工作台 → 列表 → 表单 → 导出 CSV → 消息 → 账号中心 → 主题/语言 → 退出', async ({ page }) => {
    await test.step('1 登录 admin/admin 并加载工作台 KPI', async () => {
      const dashboard = page.waitForResponse((res) => res.url().includes('/api/Admin/Index/Dashboard'));
      await login(page);
      await page.waitForURL('**/home');

      const json = await (await dashboard).json();
      expect(json.code).toBe(0);
      const kpis = json.data.kpis as Array<{ label: string; value: string }>;
      expect(kpis.length).toBeGreaterThan(0);
      // KPI 必须是后端聚合出的真实值，而不是占位符
      expect(kpis.every((kpi) => kpi.value && kpi.value !== '-')).toBeTruthy();
      const userCount = kpis.find((kpi) => kpi.label === '用户总数');
      expect(userCount, '工作台缺少“用户总数”KPI').toBeTruthy();
      expect(Number(userCount!.value.replace(/,/g, ''))).toBeGreaterThan(0);

      const values = page.locator('.kpi-value');
      await expect(values).toHaveCount(kpis.length);
      expect(await values.allInnerTexts()).toEqual(kpis.map((kpi) => kpi.value));
    });

    await test.step('2 切换深/浅主题，根节点 data-theme 跟随变化', async () => {
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-theme', 'light');

      await page.getByRole('button', { name: '深色', exact: true }).click();
      await expect(root).toHaveAttribute('data-theme', 'dark');
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('');

      await page.getByRole('button', { name: '浅色', exact: true }).click();
      await expect(root).toHaveAttribute('data-theme', 'light');
    });

    await test.step('3 切换英文后 html lang 与侧栏文案变化，再切回中文', async () => {
      const sider = page.locator('.n-layout-sider');
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');

      await page.locator('.language-switch').click();
      await page.locator('.n-dropdown-option:visible').filter({ hasText: 'English' }).first().click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
      await expect(sider.getByText('System', { exact: true })).toBeVisible();
      await expect(sider.getByText('系统管理', { exact: true })).toHaveCount(0);

      await page.locator('.language-switch').click();
      await page.locator('.n-dropdown-option:visible').filter({ hasText: '简体中文' }).first().click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();
    });

    await test.step('4 打开 /Admin/User：表格有行且总数与接口一致', async () => {
      await page.goto('/Admin/User');
      await expect(page.locator('.n-data-table')).toBeVisible();
      await expect(page.locator('.n-data-table-tbody .n-data-table-tr').first()).toBeVisible();

      const res = await page.request.get('/api/Admin/User', { params: { pageIndex: 1, pageSize: 20 } });
      expect(res.ok()).toBeTruthy();
      const json = await res.json();
      expect(json.code).toBe(0);
      const total = json.page.totalCount as number;
      expect(total).toBeGreaterThan(0);
      expect(await shownTotal(page)).toBe(total);
      expect((json.data as unknown[]).length).toBeGreaterThan(0);
    });

    await test.step('5 搜索唯一关键字：请求带 q，结果由多条变为 0 条', async () => {
      const before = await shownTotal(page);
      await page.getByPlaceholder('请输入关键字').fill(name);

      const request = page.waitForRequest(
        (req) => req.url().includes('/api/Admin/User') && new URL(req.url()).searchParams.get('q') === name,
      );
      const response = page.waitForResponse(
        (res) => res.url().includes('/api/Admin/User') && new URL(res.url()).searchParams.get('q') === name,
      );
      await page.getByRole('button', { name: '搜索' }).first().click();
      await request;
      const json = await (await response).json();

      expect(json.code).toBe(0);
      expect(json.page.totalCount).toBe(0);
      await expect.poll(() => shownTotal(page)).toBe(0);
      expect(await shownTotal(page)).toBeLessThan(before);
      // 空结果展示友好空状态，且表格中不存在该关键字
      await expect(page.locator('.n-data-table-empty')).toContainText('无数据');
      await expect(page.locator('.n-data-table-tbody .n-data-table-tr')).toHaveCount(0);
    });

    await test.step('6 只填必填项新增用户并能在列表/接口查到', async () => {
      await page.getByRole('button', { name: '新增' }).first().click();
      const modal = page.locator('.n-modal').last();
      await expect(modal).toBeVisible();

      await modal.getByPlaceholder('请输入名称').fill(name);
      const gender = modal.locator('.n-base-selection').filter({ hasText: '请选择性别' }).first();
      await gender.click();
      await page.locator('.n-base-select-option:visible').filter({ hasText: '男' }).first().click();
      await modal.locator('.n-card__footer .n-button--primary-type').click();
      await expect(page.locator('.n-message').filter({ hasText: '新增成功' })).toBeVisible();

      await page.getByPlaceholder('请输入关键字').fill(name);
      await page.getByRole('button', { name: '搜索' }).first().click();
      await expect.poll(() => shownTotal(page)).toBe(1);
      await expect(page.locator('.n-data-table-tbody .n-data-table-tr').filter({ hasText: name }).first()).toBeVisible();

      const list = await apiList(adminCtx, '/api/Admin/User', { q: name });
      expect(list.page.totalCount).toBe(1);
      const entity = list.data[0];
      createdUserId = entity.id;
      expect(entity.name).toBe(name);
      expect(entity.sex).toBe(1);
    });

    await test.step('7 导出 CSV：真实下载、文件名与内容包含当前记录', async () => {
      await page.getByRole('button', { name: '导出' }).click();
      await expect(page.getByText('导出 CSV', { exact: true })).toBeVisible();

      const request = page.waitForRequest(
        (req) =>
          req.url().includes('/api/Admin/User/export') &&
          req.url().includes('format=Csv') &&
          new URL(req.url()).searchParams.get('q') === name,
      );
      const downloadPromise = page.waitForEvent('download');
      await page.getByText('导出 CSV', { exact: true }).click();
      const [req, download] = await Promise.all([request, downloadPromise]);

      expect(new URL(req.url()).origin).toBe(new URL(page.url()).origin);
      expect(download.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);
      const body = fs.readFileSync(await download.path(), 'utf8');
      expect(body).toContain(name);
    });

    await test.step('8 通知铃铛：未读数与下拉内容一致（无数据时断言空态）', async () => {
      const countRes = await page.request.get('/Notify/Count');
      expect(countRes.ok()).toBeTruthy();
      const count = (await countRes.json()).data.count as number;

      const bell = page.locator('.n-layout-header button[aria-label*="消息通知"]');
      await expect(bell).toBeVisible();
      await bell.click();
      await expect(page.locator('.notify-bell')).toBeVisible();

      if (count > 0) {
        await expect(page.locator('.n-badge-sup').first()).toHaveAttribute('title', count > 99 ? '99+' : String(count));
        await expect(page.locator('.bell-item').first()).toBeVisible();
      } else {
        await expect(page.locator('.bell-empty')).toContainText('暂无未读消息');
      }
      await page.keyboard.press('Escape');
    });

    await test.step('9 个人中心与安全中心可打开且关键区块可用', async () => {
      await page.getByRole('button', { name: /管理员/ }).click();
      await page.getByText('个人资料', { exact: true }).click();
      await page.waitForURL('**/account/profile');
      const card = page.locator('.profile-card');
      await expect(card).toBeVisible();
      await expect(page.locator('.identity-account')).toHaveText(`@${username}`);
      const info = await (await page.request.get('/api/Admin/User/Info')).json();
      const nickInput = card.locator('.n-form-item').filter({ hasText: '昵称' }).locator('input');
      await expect(nickInput).toHaveValue(info.data.displayName || '');

      await page.getByRole('button', { name: /管理员/ }).click();
      await page.getByText('安全设置', { exact: true }).click();
      await page.waitForURL('**/account/security');
      await expect(page.getByText('账号安全', { exact: true })).toBeVisible();
      await expect(page.locator('.n-card-header__main').filter({ hasText: '修改密码' })).toBeVisible();
    });

    await test.step('10 退出登录回到登录页，受保护页面重新拦截', async () => {
      await page.getByRole('button', { name: /管理员/ }).click();
      await page.getByText('退出登录', { exact: true }).click();
      await page.waitForURL(/\/login/);
      await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();

      await page.goto('/Admin/User');
      await page.waitForURL(/\/login/);
      await expect(page.getByPlaceholder('请输入密码')).toBeVisible();
    });
  });
});
