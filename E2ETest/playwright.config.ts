import { defineConfig } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:7121';

export default defineConfig({
  testDir: './tests',
  // 用例会写入演示库数据，串行执行避免互相干扰
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './tests/global-setup.ts',
  use: {
    baseURL,
    storageState: '.auth/admin.json',
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: process.env.E2E_NO_WEBSERVER
    ? undefined
    : {
        command: 'dotnet run --project ../CubeDemo/NaiveUICubeDemo.csproj --no-build --no-launch-profile',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
        env: {
          ASPNETCORE_ENVIRONMENT: 'Development',
          ASPNETCORE_URLS: baseURL,
        },
      },
});
