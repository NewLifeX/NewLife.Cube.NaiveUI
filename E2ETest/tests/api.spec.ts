import { expect, test, type APIRequestContext } from '@playwright/test';

let ctx: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  await ctx.dispose();
});

test.describe('API 契约与导出', () => {
  test('登录用户信息与菜单接口可用', async () => {
    const info = await (await ctx.get('/Auth/Info')).json();
    expect(info.code).toBe(0);
    expect(info.data?.name).toBe('admin');

    const menus = await (await ctx.get('/Cube/MenuTree')).json();
    expect(menus.code).toBe(0);
    const urls = JSON.stringify(menus.data);
    expect(urls).toContain('/School/Student');
    expect(urls).toContain('/Admin/User');
  });

  test('未登录调用实体接口被拒绝', async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const res = await anonymous.get('/api/School/Student');
    const body = await res.json().catch(() => null);
    const denied = [401, 403].includes(res.status()) || [401, 403].includes(body?.code);
    expect(denied, `HTTP ${res.status()} body ${JSON.stringify(body)}`).toBe(true);
    await anonymous.dispose();
  });

  for (const format of ['Csv', 'Json', 'Xml', 'Excel']) {
    test(`导出 ${format} 返回文件内容`, async () => {
      const res = await ctx.get(`/api/School/Student/export?format=${format}`);
      expect(res.ok(), `HTTP ${res.status()}`).toBeTruthy();
      const body = await res.body();
      expect(body.length).toBeGreaterThan(0);
    });
  }

  test('后端不支持的导出格式返回明确错误', async () => {
    // 前端导出菜单含“导出模板”，当前后端返回业务错误而非文件，需明确提示
    const res = await ctx.get('/api/School/Student/export?format=ExcelTemplate');
    const json = await res.json();
    expect(json.code).not.toBe(0);
    expect(String(json.message)).toContain('不支持的导出格式');
  });

  test('导入非法文件返回明确错误且不崩溃', async () => {
    const res = await ctx.post('/api/School/Student/import', {
      multipart: {
        file: {
          name: 'bad.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          buffer: Buffer.from('not an excel file'),
        },
      },
    });
    expect(res.ok(), `HTTP ${res.status()}`).toBeTruthy();
    const json = await res.json();
    expect(json.code, JSON.stringify(json)).not.toBe(0);
    expect(String(json.message)).toContain('导入文件解析失败');
  });

  test('元数据接口包含列表、表单与详情字段', async () => {
    const res = await ctx.get('/api/School/Student/meta');
    const json = await res.json();
    expect(json.code).toBe(0);
    expect(Array.isArray(json.data.list)).toBe(true);
    expect(Array.isArray(json.data.form)).toBe(true);
    expect(Array.isArray(json.data.detail)).toBe(true);
    expect(Array.isArray(json.data.search)).toBe(true);
  });
});
