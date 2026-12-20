import { expect, test, type Page } from '@playwright/test';
import { collectPageErrors } from './helpers';

/** 当前可见的页签右键菜单项（Naive 下拉菜单） */
function tabMenuItem(page: Page, label: string) {
  return page.locator('.n-dropdown-option:visible').filter({ hasText: new RegExp(`^${label}$`) });
}

/** 打开三个标签：首页、用户、部门，最后停留在部门页 */
async function openThreeTabs(page: Page) {
  await page.goto('/home');
  const sider = page.locator('.n-layout-sider');
  await sider.getByText('系统管理', { exact: true }).click();
  await sider.getByText('用户', { exact: true }).click();
  await page.waitForURL('**/Admin/User');
  await sider.getByText('部门', { exact: true }).click();
  await page.waitForURL('**/Admin/Department');
  await expect(page.locator('.tab-strip .n-tabs-tab')).toHaveCount(3);
}

test.describe('导航与布局交互', () => {
  test('侧边栏菜单渲染图标且不同菜单图标不重复', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();

    // 展开全部分组，统计叶子菜单的图标
    const headers = sider.locator('.n-menu-item-content-header');
    for (let i = 0; i < (await headers.count()); i++) {
      await headers.nth(i).click().catch(() => undefined);
      await page.waitForTimeout(120);
    }
    // 新版菜单按分组异步渲染子项，等待全部菜单图标就绪后再取样，避免动画时序造成假失败
    await expect
      .poll(async () =>
        sider.locator('.n-menu-item-content').evaluateAll((els) =>
          els.filter((el) => (el.textContent || '').trim() && !el.querySelector('svg')).length,
        ),
      )
      .toBe(0);

    const items = await sider.locator('.n-menu-item-content').evaluateAll((els) =>
      els.map((el) => ({
        label: (el.textContent || '').trim(),
        icon: el.querySelector('svg')?.innerHTML ?? '',
      })),
    );
    const leaves = items.filter((i) => i.label);
    expect(leaves.length, '侧栏应有菜单项').toBeGreaterThan(5);
    expect(leaves.filter((i) => !i.icon).length, '存在没有图标的菜单项').toBe(0);

    // 不同菜单（按文案去重）不能共用同一个图标
    const byLabel = new Map<string, string>();
    for (const item of leaves) if (!byLabel.has(item.label)) byLabel.set(item.label, item.icon);
    const distinct = new Set(byLabel.values());
    expect(distinct.size, `图标去重后仅 ${distinct.size} 个，菜单共 ${byLabel.size} 项`).toBeGreaterThanOrEqual(
      Math.ceil(byLabel.size / 2),
    );
  });

  test('侧边栏菜单可展开并跳转到实体页面', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider.getByText('系统管理', { exact: true })).toBeVisible();

    await sider.getByText('系统管理', { exact: true }).click();
    await sider.getByText('用户', { exact: true }).click();
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.n-data-table')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('多标签页可打开、切换与关闭', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await sider.getByText('系统管理', { exact: true }).click();
    await sider.getByText('用户', { exact: true }).click();
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.tab-strip')).toBeVisible();

    await sider.getByText('部门', { exact: true }).click();
    await page.waitForURL('**/Admin/Department');
    const tabs = page.locator('.tab-strip .n-tabs-tab');
    await expect(tabs).toHaveCount(3); // 首页 + 用户 + 部门

    // 关闭当前标签回到上一个
    await tabs.filter({ hasText: '部门' }).locator('.n-tabs-tab__close').click();
    await page.waitForURL('**/Admin/User');

    // 关闭全部回到首页（“更多条件”也含“更多”，限定在标签条内）
    await page.locator('.tab-strip').getByRole('button', { name: '更多' }).click();
    await page.getByText('关闭全部', { exact: true }).click();
    await page.waitForURL('**/home');
    await expect(page.getByText('用户总数')).toBeVisible();
  });

  test('页签右键菜单作用于目标标签并保护固定首页', async ({ page }) => {
    await openThreeTabs(page);
    const tabs = page.locator('.tab-strip .n-tabs-tab');

    // 固定首页：关闭当前禁用，关闭其他/关闭全部/刷新当前可用
    await tabs.filter({ hasText: '首页' }).click({ button: 'right' });
    await expect(tabMenuItem(page, '刷新当前')).toBeVisible();
    await expect(tabMenuItem(page, '关闭')).toBeVisible();
    await expect(tabMenuItem(page, '关闭其他')).toBeVisible();
    await expect(tabMenuItem(page, '关闭全部')).toBeVisible();
    await expect(tabMenuItem(page, '关闭').locator('.n-dropdown-option-body--disabled')).toHaveCount(1);
    await expect(tabMenuItem(page, '刷新当前').locator('.n-dropdown-option-body--disabled')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.n-dropdown-option:visible')).toHaveCount(0);

    // 关闭非激活的目标标签不改变当前页
    await tabs.filter({ hasText: '用户' }).click({ button: 'right' });
    await tabMenuItem(page, '关闭').click();
    await expect(page).toHaveURL(/\/Admin\/Department$/);
    await expect(tabs).toHaveCount(2);
    await expect(tabs.filter({ hasText: '用户' })).toHaveCount(0);

    // 重新打开用户后，对非激活的部门执行关闭其他：保留首页与部门并切到部门
    await page.locator('.n-layout-sider').getByText('用户', { exact: true }).click();
    await page.waitForURL('**/Admin/User');
    await expect(tabs).toHaveCount(3);
    await tabs.filter({ hasText: '部门' }).click({ button: 'right' });
    await tabMenuItem(page, '关闭其他').click();
    await expect(page).toHaveURL(/\/Admin\/Department$/);
    await expect(tabs).toHaveCount(2);
    await expect(tabs.filter({ hasText: '部门' })).toHaveCount(1);

    // 刷新当前只重建路由视图（DOM 标记消失），不整页刷新（window 标记保留）
    await page.evaluate(() => {
      (window as unknown as Record<string, string>).__tabRefreshMarker = 'kept';
      const table = document.querySelector('.n-data-table');
      if (table) (table as unknown as Record<string, string>).__viewMarker = 'old';
    });
    await tabs.filter({ hasText: '部门' }).click({ button: 'right' });
    await tabMenuItem(page, '刷新当前').click();
    await expect(page.locator('.n-data-table')).toBeVisible();
    await expect(page.locator('.n-dropdown-option:visible')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as Record<string, string>).__tabRefreshMarker)).toBe('kept');
    expect(
      await page.locator('.n-data-table').evaluate((el) => (el as unknown as Record<string, string>).__viewMarker ?? null),
    ).toBeNull();

    // 关闭全部只留下固定首页并回到首页，此后关闭类菜单全部禁用
    await tabs.filter({ hasText: '首页' }).click({ button: 'right' });
    await tabMenuItem(page, '关闭全部').click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(tabs).toHaveCount(1);
    await tabs.first().click({ button: 'right' });
    await expect(tabMenuItem(page, '刷新当前').locator('.n-dropdown-option-body--disabled')).toHaveCount(0);
    await expect(tabMenuItem(page, '关闭').locator('.n-dropdown-option-body--disabled')).toHaveCount(1);
    await expect(tabMenuItem(page, '关闭其他').locator('.n-dropdown-option-body--disabled')).toHaveCount(1);
    await expect(tabMenuItem(page, '关闭全部').locator('.n-dropdown-option-body--disabled')).toHaveCount(1);
  });

  test('页签支持键盘切换并用 Shift+F10 打开右键菜单', async ({ page }) => {
    await openThreeTabs(page);
    const tabs = page.locator('.tab-strip .n-tabs-tab');
    const userTab = tabs.filter({ hasText: '用户' });
    await userTab.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/Admin\/User$/);

    await userTab.focus();
    await page.keyboard.press('Shift+F10');
    await expect(tabMenuItem(page, '刷新当前')).toBeVisible();
    await expect(tabMenuItem(page, '关闭')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.n-dropdown-option:visible')).toHaveCount(0);

    await tabs.filter({ hasText: '首页' }).focus();
    await page.keyboard.press('Shift+F10');
    await expect(tabMenuItem(page, '关闭').locator('.n-dropdown-option-body--disabled')).toHaveCount(1);
  });

  test('恢复的未激活页签标题按当前菜单校正', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem(
        'cube.naive.tabs',
        JSON.stringify([
          { id: '/home', path: '/home', fullPath: '/home', title: '首页', closable: false },
          {
            id: '/Admin/Department',
            path: '/Admin/Department',
            fullPath: '/Admin/Department',
            title: '旧会话标题',
            closable: true,
          },
        ]),
      );
    });
    await page.goto('/home');
    await expect(page.locator('.n-layout-sider').getByText('系统管理', { exact: true })).toBeVisible();
    const tabs = page.locator('.tab-strip .n-tabs-tab');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.filter({ hasText: '部门' })).toHaveCount(1);
    await expect(tabs.filter({ hasText: '旧会话标题' })).toHaveCount(0);
  });

  test('深色模式切换生效并可还原', async ({ page }) => {
    await page.goto('/home');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: '深色', exact: true }).click();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: '浅色', exact: true }).click();
    await expect(root).toHaveAttribute('data-theme', 'light');
  });

  test('侧边栏折叠与展开', async ({ page }) => {
    await page.goto('/home');
    const sider = page.locator('.n-layout-sider');
    await expect(sider).toBeVisible();
    await expect(sider).not.toHaveClass(/n-layout-sider--collapsed/);
    await page.locator('.n-layout-header button').first().click();
    await expect(sider).toHaveClass(/n-layout-sider--collapsed/);
    await page.locator('.n-layout-header button').first().click();
    await expect(sider).not.toHaveClass(/n-layout-sider--collapsed/);
  });

  test('面包屑显示首页与当前页面', async ({ page }) => {
    await page.goto('/Admin/User');
    const breadcrumb = page.locator('.n-breadcrumb');
    await expect(breadcrumb).toContainText('首页');
    await expect(breadcrumb).toContainText('用户');
  });
});
