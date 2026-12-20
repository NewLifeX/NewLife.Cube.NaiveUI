import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
  apiGet,
  apiList,
  createParameter,
  expectMessage,
  openAddModal,
  resetSearch,
  searchKeyword,
  selectModalOption,
  submitModal,
  tableRows,
  uniqueName,
} from './helpers';

let ctx: APIRequestContext;
const createdIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const id of createdIds) await apiDelete(ctx, `/api/Admin/Parameter/${id}`);
  await ctx.dispose();
});

/**
 * 原演示实体学生 /School/Student 随薄宿主移除，这里改用后端真实存在的字典参数 /Admin/Parameter。
 * 覆盖列表表头、新增落库、必填校验、搜索/空状态/重置、编辑、详情、图表切换、分页、批量删除与删除。
 * 字段名依据 /api/Admin/Parameter/meta：Name（必填）、Category、Value、Kind（必填枚举）、Ex1/Ex2/Ex3（必填数值）。
 */
test.describe('字典参数实体完整操作', () => {
  test('列表加载：表头与操作列正确', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '编号' })).toBeVisible();
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: '类别' })).toBeVisible();
    await expect(headers.filter({ hasText: '数值' })).toBeVisible();
    await expect(headers.filter({ hasText: '种类' })).toBeVisible();
    await expect(headers.filter({ hasText: '启用' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('新增：界面提交后落库并可搜索到', async ({ page }) => {
    const name = uniqueName('E2E参数新增');
    const category = uniqueName('E2E类别');
    await page.goto('/Admin/Parameter');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByPlaceholder('请输入类别').fill(category);
    await modal.getByPlaceholder('请输入数值').fill('123');
    await selectModalOption(page, '请选择种类', '普通');
    await modal.getByPlaceholder('请输入扩展1').fill('7');
    await modal.getByPlaceholder('请输入扩展2').fill('8.5');
    await modal.getByPlaceholder('请输入扩展3').fill('9.25');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, name);
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);

    // 后端落库校验
    const list = await apiList(ctx, '/api/Admin/Parameter', { q: name });
    expect(list.page.totalCount).toBe(1);
    const row = list.data[0];
    createdIds.push(row.id);
    expect(row.name).toBe(name);
    expect(row.category).toBe(category);
    expect(row.value).toBe('123');
    expect(row.kind).toBe(0);
    // 扩展字段不在列表投影中，按主键读取详情校验
    const entity = await apiGet(ctx, `/api/Admin/Parameter/${row.id}`);
    expect(entity.ex1).toBe(7);
  });

  test('表单校验：必填为空时拦截提交', async ({ page }) => {
    await page.goto('/Admin/Parameter');
    await openAddModal(page);
    await submitModal(page);
    const alert = page.locator('.n-modal .n-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('名称不能为空');
    await expect(alert).toContainText('种类不能为空');
    await expect(alert).toContainText('扩展1不能为空');
    await expect(alert).toContainText('扩展2不能为空');
    await expect(alert).toContainText('扩展3不能为空');
    // 弹窗未关闭，取消后回到列表
    await page.locator('.n-modal .n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('搜索与空状态：按类别筛选无匹配显示暂无数据，重置恢复', async ({ page }) => {
    const name = uniqueName('E2E参数搜索');
    const category = uniqueName('E2E搜索类别');
    const row = await createParameter(ctx, name, category);
    createdIds.push(row.id);

    await page.goto('/Admin/Parameter');
    // Q 关键字字段已随新版元数据移除：改用仍下发的 Category 筛选控件
    await page.getByPlaceholder('请输入类别').fill(category);
    await page.getByRole('button', { name: '搜索' }).first().click();
    await expect(tableRows(page)).toHaveCount(1);
    await expect(page.getByText(name)).toBeVisible();

    await page.getByPlaceholder('请输入类别').fill(uniqueName('E2E不存在'));
    await page.getByRole('button', { name: '搜索' }).first().click();
    await expect(page.getByText('暂无数据').or(page.getByText('无数据'))).toBeVisible();

    await resetSearch(page);
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);
  });

  test('编辑：修改名称后落库更新', async ({ page }) => {
    const name = uniqueName('E2E参数编辑');
    const newName = uniqueName('E2E参数已编辑');
    const row = await createParameter(ctx, name);
    createdIds.push(row.id);

    await page.goto('/Admin/Parameter');
    await searchKeyword(page, name);
    const dataRow = tableRows(page).filter({ hasText: name }).first();
    await dataRow.getByRole('button', { name: '编辑' }).click();
    await expect(page.locator('.n-card-header__main').filter({ hasText: '编辑' })).toBeVisible();
    await page.locator('.n-modal').last().getByPlaceholder('请输入名称').fill(newName);
    await submitModal(page);
    await expectMessage(page, '编辑成功');

    await searchKeyword(page, newName);
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(1);
    const list = await apiList(ctx, '/api/Admin/Parameter', { q: newName });
    expect(list.data.some((item: { id: number; name: string }) => item.id === row.id && item.name === newName)).toBe(true);
  });

  test('详情：弹窗展示字段值', async ({ page }) => {
    const name = uniqueName('E2E参数详情');
    const category = uniqueName('E2E详情类别');
    const row = await createParameter(ctx, name, category);
    createdIds.push(row.id);

    await page.goto('/Admin/Parameter');
    await searchKeyword(page, name);
    await tableRows(page).filter({ hasText: name }).first().getByRole('button', { name: '详情' }).click();
    const modal = page.locator('.n-modal').filter({ has: page.locator('.n-card-header__main', { hasText: '详情' }) });
    await expect(modal).toBeVisible();
    await expect(modal).toContainText(name);
    await expect(modal).toContainText(category);
    await modal.locator('.n-card-header__close').click();
    await expect(modal).toBeHidden();
  });

  test('图表切换：图表与表格视图可来回切换', async ({ page }) => {
    // 新版元数据 /Admin/Parameter/charts 返回空数组，皮肤按约定隐藏图表入口（SPA-30r）；
    // 改用仍有图表配置的 /Cube/CronJob 验证切换能力。
    await page.goto('/Cube/CronJob');
    const viewSwitch = page.locator('.list-view-switch .n-radio-button');
    const chartButton = viewSwitch.filter({ hasText: '图表' });
    await expect(chartButton).toBeVisible({ timeout: 15_000 });
    await chartButton.click();
    await expect(page.locator('.chart-list')).toBeVisible();
    await viewSwitch.filter({ hasText: '表格' }).click();
    await expect(page.locator('.n-data-table')).toBeVisible();
  });

  test('分页：数据超过一页时可翻页', async ({ page }) => {
    const prefix = uniqueName('E2E参数分页');
    for (let i = 0; i < 21; i++) {
      const row = await createParameter(ctx, `${prefix}_${i}`);
      createdIds.push(row.id);
    }
    await page.goto('/Admin/Parameter');
    await searchKeyword(page, prefix);
    await expect(page.locator('.n-pagination')).toBeVisible();
    const prefixText = await page.locator('.n-pagination-prefix').textContent();
    expect(prefixText).toContain('共');

    await page.locator('.n-pagination-item--button').last().click();
    await expect(page.locator('.n-pagination-item--active')).toHaveText('2');
    expect(await tableRows(page).count()).toBeGreaterThan(0);
  });

  test('批量删除：勾选多条后删除', async ({ page }) => {
    const a = await createParameter(ctx, uniqueName('E2E参数批A'));
    const b = await createParameter(ctx, uniqueName('E2E参数批B'));
    createdIds.push(a.id, b.id);

    await page.goto('/Admin/Parameter');
    await searchKeyword(page, 'E2E参数批');
    const rows = tableRows(page).filter({ hasText: 'E2E参数批' });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      await row.locator('.n-checkbox').click();
    }
    await page.getByRole('button', { name: '批量删除' }).first().click();
    await page.locator('.n-dialog').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '操作成功');
    await expect(tableRows(page).filter({ hasText: 'E2E参数批' })).toHaveCount(0);
  });

  test('删除：确认后记录消失', async ({ page }) => {
    const name = uniqueName('E2E参数删除');
    const row = await createParameter(ctx, name);
    createdIds.push(row.id);

    await page.goto('/Admin/Parameter');
    await searchKeyword(page, name);
    await tableRows(page).filter({ hasText: name }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(0);

    const list = await apiList(ctx, '/api/Admin/Parameter', { q: name });
    expect(list.page.totalCount).toBe(0);
  });
});
