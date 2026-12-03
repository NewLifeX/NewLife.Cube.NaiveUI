import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
  apiList,
  createClass,
  createStudent,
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
let classEntity: { id: number; name: string };
const createdStudentIds: number[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  classEntity = await createClass(ctx, uniqueName('E2E班级'));
});

test.afterAll(async () => {
  for (const id of createdStudentIds) await apiDelete(ctx, `/api/School/Student/${id}`);
  if (classEntity?.id) await apiDelete(ctx, `/api/School/Class/${classEntity.id}`);
  await ctx.dispose();
});

test.describe('学生实体完整操作', () => {
  test('列表加载：表头与操作列正确', async ({ page }) => {
    await page.goto('/School/Student');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '编号' })).toBeVisible();
    await expect(headers.filter({ hasText: '名称' })).toBeVisible();
    await expect(headers.filter({ hasText: '性别' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('新增：界面提交后落库并可搜索到', async ({ page }) => {
    const name = uniqueName('E2E学生新增');
    await page.goto('/School/Student');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await selectModalOption(page, '请选择班级', classEntity.name);
    await selectModalOption(page, '请选择性别', '男');
    await modal.getByPlaceholder('请输入年龄').fill('20');
    await modal.getByPlaceholder('请输入体重').fill('65.5');
    await modal.getByPlaceholder('请输入存款').fill('888.88');
    await modal.getByPlaceholder('请输入手机').fill('13800138000');
    await modal.getByPlaceholder('请输入地址').fill('E2E地址');
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, name);
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);

    // 后端落库校验
    const list = await apiList(ctx, '/api/School/Student', { q: name });
    expect(list.page.totalCount).toBe(1);
    const row = list.data[0];
    createdStudentIds.push(row.id);
    expect(row.name).toBe(name);
    expect(row.sex).toBe(1);
    expect(row.age).toBe(20);
    expect(row.classId).toBe(classEntity.id);
  });

  test('表单校验：必填为空时拦截提交', async ({ page }) => {
    await page.goto('/School/Student');
    await openAddModal(page);
    await submitModal(page);
    const alert = page.locator('.n-modal .n-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('性别不能为空');
    await expect(alert).toContainText('年龄不能为空');
    await expect(alert).toContainText('体重不能为空');
    await expect(alert).toContainText('存款不能为空');
    // 弹窗未关闭，取消后回到列表
    await page.locator('.n-modal .n-card__footer').getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.n-modal')).toBeHidden();
  });

  test('搜索与空状态：无匹配显示暂无数据，重置恢复', async ({ page }) => {
    const name = uniqueName('E2E学生搜索');
    const row = await createStudent(ctx, name, classEntity.id);
    createdStudentIds.push(row.id);

    await page.goto('/School/Student');
    await searchKeyword(page, name);
    await expect(tableRows(page)).toHaveCount(1);
    await expect(page.getByText(name)).toBeVisible();

    await searchKeyword(page, uniqueName('E2E不存在'));
    await expect(page.getByText('暂无数据').or(page.getByText('无数据'))).toBeVisible();

    await resetSearch(page);
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);
  });

  test('编辑：修改名称后落库更新', async ({ page }) => {
    const name = uniqueName('E2E学生编辑');
    const newName = uniqueName('E2E学生已编辑');
    const row = await createStudent(ctx, name, classEntity.id);
    createdStudentIds.push(row.id);

    await page.goto('/School/Student');
    await searchKeyword(page, name);
    const dataRow = tableRows(page).filter({ hasText: name }).first();
    await dataRow.getByRole('button', { name: '编辑' }).click();
    await expect(page.locator('.n-card-header__main').filter({ hasText: '编辑' })).toBeVisible();
    await page.locator('.n-modal').last().getByPlaceholder('请输入名称').fill(newName);
    await submitModal(page);
    await expectMessage(page, '编辑成功');

    await searchKeyword(page, newName);
    await expect(tableRows(page).filter({ hasText: newName })).toHaveCount(1);
    const list = await apiList(ctx, '/api/School/Student', { q: newName });
    expect(list.data.some((item: { id: number; name: string }) => item.id === row.id && item.name === newName)).toBe(true);
  });

  test('详情：弹窗展示字段值', async ({ page }) => {
    const name = uniqueName('E2E学生详情');
    const row = await createStudent(ctx, name, classEntity.id);
    createdStudentIds.push(row.id);

    await page.goto('/School/Student');
    await searchKeyword(page, name);
    await tableRows(page).filter({ hasText: name }).first().getByRole('button', { name: '详情' }).click();
    const modal = page.locator('.n-modal').filter({ has: page.locator('.n-card-header__main', { hasText: '详情' }) });
    await expect(modal).toBeVisible();
    await expect(modal).toContainText(name);
    await expect(modal).toContainText('男');
    await modal.locator('.n-card-header__close').click();
    await expect(modal).toBeHidden();
  });

  test('图表切换：图表与表格视图可来回切换', async ({ page }) => {
    await page.goto('/School/Student');
    await page.getByRole('button', { name: '图表' }).click();
    await page.getByRole('button', { name: '表格' }).click();
    await expect(page.locator('.n-data-table')).toBeVisible();
  });

  test('分页：数据超过一页时可翻页', async ({ page }) => {
    for (let i = 0; i < 21; i++) {
      const row = await createStudent(ctx, uniqueName(`E2E分页${i}`), classEntity.id);
      createdStudentIds.push(row.id);
    }
    await page.goto('/School/Student');
    await expect(page.locator('.n-pagination')).toBeVisible();
    const prefix = await page.locator('.n-pagination-prefix').textContent();
    expect(prefix).toContain('共');

    await page.locator('.n-pagination-item--button').last().click();
    await expect(page.locator('.n-pagination-item--active')).toHaveText('2');
    expect(await tableRows(page).count()).toBeGreaterThan(0);
  });

  test('批量删除：勾选多条后删除', async ({ page }) => {
    const a = await createStudent(ctx, uniqueName('E2E批量A'), classEntity.id);
    const b = await createStudent(ctx, uniqueName('E2E批量B'), classEntity.id);
    createdStudentIds.push(a.id, b.id);

    await page.goto('/School/Student');
    await searchKeyword(page, 'E2E批量');
    const rows = tableRows(page).filter({ hasText: 'E2E批量' });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      await row.locator('.n-checkbox').click();
    }
    await page.getByRole('button', { name: '批量删除' }).click();
    await page.locator('.n-dialog').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '批量删除成功');
    await expect(tableRows(page).filter({ hasText: 'E2E批量' })).toHaveCount(0);
  });

  test('删除：确认后记录消失', async ({ page }) => {
    const name = uniqueName('E2E学生删除');
    const row = await createStudent(ctx, name, classEntity.id);
    createdStudentIds.push(row.id);

    await page.goto('/School/Student');
    await searchKeyword(page, name);
    await tableRows(page).filter({ hasText: name }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(0);

    const list = await apiList(ctx, '/api/School/Student', { q: name });
    expect(list.page.totalCount).toBe(0);
  });
});
