import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { assertNoOutputArg, validateMockBaseUrl } from './mock-config-guard.ts';

/**
 * 全接口 mock 的专用配置（SPA-12 我的租户、菜单搜索 searchable）。
 *
 * 只运行 tenant-setting.spec.ts 与 menu-searchable.spec.ts，绝不启动真实 .NET 后端，也不拉起前端服务：
 * 前端页面服务由调用方预先启动并通过 E2E_MOCK_BASE_URL 传入，且必须是
 * `http://localhost|127.0.0.1:端口` 的纯 origin（拒绝路径、查询、hash、凭据）。
 * globalSetup 用 Node http.get（不跟随重定向）探测就绪，3xx 视为失败；
 * 用例内用 context.route 对所有请求检查 origin，不等于基址 origin 一律 abort 并记录。
 *
 * 前提：回环端口上只有本测试启动的静态前端服务。浏览器网络栈在服务端 3xx 后自行发起的重定向第二跳
 * 若无法被 route 拦截，不再额外防护，而是依赖这一前提（就绪探测已拒绝根路径 3xx）。
 *
 * 输出目录：配置自己 mkdtemp 创建全新的临时目录，不读取任何环境变量，也不接受命令行 --output
 * （出现即抛错），因此不会清空任何已有目录。Playwright 的 worker 进程重载配置时会各自再创建一个，
 * 残留的空临时目录可以接受。
 * 原 playwright.mock.config.ts 排除这两份用例，两套配置互不重复收集。
 */
assertNoOutputArg(process.argv);
const baseURL = validateMockBaseUrl(process.env.E2E_MOCK_BASE_URL);
const outputDir = mkdtempSync(path.join(os.tmpdir(), 'pw-naiveui-'));
const hostname = new URL(baseURL).hostname;

export default defineConfig({
  testDir: './tests-mock',
  testMatch: ['**/tenant-setting.spec.ts', '**/menu-searchable.spec.ts'],
  outputDir,
  globalSetup: './mock-global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL,
    locale: 'zh-CN',
    viewport: { width: 1440, height: 900 },
    // 仅用于通过前端路由守卫；所有接口均由 mock 返回
    storageState: {
      cookies: [{ name: 'token', value: 'mock-token', domain: hostname, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }],
      origins: [],
    },
  },
});
