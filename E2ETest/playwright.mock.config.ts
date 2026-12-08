import { defineConfig } from '@playwright/test';

/**
 * 前端 Mock E2E：只启动 Vite 前端服务（随机端口由 MOCK_PORT 传入），
 * 所有后端请求由用例用 page.route 拦截，不启动 .NET 后端、不访问数据库。
 */
const port = process.env.MOCK_PORT || '5197';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests-mock',
  // 这两份由 playwright.mock.tenant.config.ts 专用配置收集，避免两套配置重复运行
  testIgnore: ['**/tenant-setting.spec.ts', '**/menu-searchable.spec.ts'],
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL,
    locale: 'zh-CN',
    viewport: { width: 1280, height: 900 },
    // 仅用于通过前端路由守卫；所有接口均由 mock 返回
    storageState: {
      cookies: [{ name: 'token', value: 'mock-token', domain: '127.0.0.1', path: '/' }],
      origins: [],
    },
  },
  webServer: {
    command: `pnpm --dir ../NewLife.Cube.NaiveUI/web exec vite --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: `${baseURL}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
