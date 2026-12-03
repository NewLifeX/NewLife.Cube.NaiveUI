import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  apiDelete,
  apiList,
  expectMessage,
  openAddModal,
  searchKeyword,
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
  for (const id of createdIds) await apiDelete(ctx, `/api/Test/TestField/${id}`);
  await ctx.dispose();
});

test.describe('字段类型全覆盖页面', () => {
  test('列表加载：字段列与操作列完整', async ({ page }) => {
    await page.goto('/Test/TestField');
    const headers = page.locator('.n-data-table-th');
    await expect(headers.filter({ hasText: '短文本' })).toBeVisible();
    await expect(headers.filter({ hasText: '长文本' })).toBeVisible();
    await expect(headers.filter({ hasText: '种类' })).toBeVisible();
    await expect(headers.filter({ hasText: /^操作$/ })).toBeVisible();
  });

  test('新增表单：全部字段控件渲染', async ({ page }) => {
    await page.goto('/Test/TestField');
    const modal = await openAddModal(page);
    const labels = [
      '短文本', '长文本', '整数', '长整数', '金额', '双精度', '单精度', '启用', '创建时间',
      '种类', '唯一标识', '附件', '头像', 'Json', '富文本', 'Markdown', '颜色', '图标',
      '邮箱', '手机', '网址', '单选', '多选', '用户', '下拉表格', '下拉表格(多选)',
    ];
    for (const label of labels) {
      await expect(modal.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await modal.locator('.n-card__footer').getByRole('button', { name: '取消' }).click();
  });

  test('表单校验：必填短文本为空时拦截', async ({ page }) => {
    await page.goto('/Test/TestField');
    await openAddModal(page);
    await submitModal(page);
    const alert = page.locator('.n-modal .n-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('短文本不能为空');
    await page.locator('.n-modal .n-card__footer').getByRole('button', { name: '取消' }).click();
  });

  test('新增、搜索、编辑、详情、删除全流程', async ({ page }) => {
    const shortText = uniqueName('E2E字段');
    const newShortText = uniqueName('E2E字段已编辑');

    await page.goto('/Test/TestField');
    const modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入短文本').fill(shortText);
    await modal.getByPlaceholder('请输入长文本').fill('这是一段用于 E2E 测试的长文本内容');
    await modal.getByPlaceholder('请输入整数').fill('123');
    await modal.getByPlaceholder('请输入长整数').fill('123456789');
    await modal.getByPlaceholder('请输入金额').fill('99.99');
    await modal.getByPlaceholder('请输入双精度').fill('1.25');
    await modal.getByPlaceholder('请输入单精度').fill('2.5');
    await modal.getByPlaceholder('请输入邮箱').fill('e2e@example.com');
    await modal.getByPlaceholder('请输入手机').fill('13900139000');
    await modal.getByPlaceholder('请输入网址').fill('https://newlifex.com');
    await modal.getByPlaceholder('请输入颜色值，如 #18a058').fill('#1677ff');
    await modal.locator('.n-switch').click();
    await submitModal(page);
    await expectMessage(page, '新增成功');

    await searchKeyword(page, shortText);
    const row = tableRows(page).filter({ hasText: shortText }).first();
    await expect(row).toBeVisible();

    const list = await apiList(ctx, '/api/Test/TestField', { q: shortText });
    expect(list.page.totalCount).toBe(1);
    const entity = list.data[0];
    createdIds.push(entity.id);
    expect(entity.shortText).toBe(shortText);
    expect(entity.int32Val).toBe(123);
    expect(entity.mailVal).toBe('e2e@example.com');
    expect(entity.enable).toBe(true);

    // 编辑
    await row.getByRole('button', { name: '编辑' }).click();
    await page.locator('.n-modal').last().getByPlaceholder('请输入短文本').fill(newShortText);
    await submitModal(page);
    await expectMessage(page, '编辑成功');
    await searchKeyword(page, newShortText);
    await expect(tableRows(page).filter({ hasText: newShortText })).toHaveCount(1);

    // 详情
    await tableRows(page).filter({ hasText: newShortText }).first().getByRole('button', { name: '详情' }).click();
    const detail = page.locator('.n-modal').filter({ has: page.locator('.n-card-header__main', { hasText: '详情' }) });
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(newShortText);
    await detail.locator('.n-card-header__close').click();

    // 删除
    await tableRows(page).filter({ hasText: newShortText }).first().getByRole('button', { name: '删除' }).click();
    await page.locator('.n-popover').getByRole('button', { name: '删除' }).click();
    await expectMessage(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: newShortText })).toHaveCount(0);
  });
});
