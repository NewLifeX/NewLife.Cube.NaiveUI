/**
 * mock E2E 配置守卫测试。运行：`node --test mock-config-guard.test.ts`（需 Node 22.18+/24，直接执行 TypeScript）。
 *
 * 前半部分测纯函数，后半部分用真实的 `playwright test --list` 验证两份配置的行为：
 * 校验失败即中止、--output 被拒、两套配置的 testMatch/testIgnore 互不重复。
 * 专用配置每次加载都会 mkdtemp 一个空临时目录（含 --list），残留的空目录可以接受。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { assertNoOutputArg, isAllowedUrl, probeMockOrigin, validateMockBaseUrl } from './mock-config-guard.ts';

const workDirs: string[] = [];
function workDir(): string {
  const dir = mkdtempSync(join(os.tmpdir(), 'mock-guard-'));
  workDirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of workDirs) rmSync(dir, { recursive: true, force: true });
});

describe('E2E_MOCK_BASE_URL 校验', () => {
  it('只接受带端口的回环纯 origin（末尾单个 / 可有可无）', () => {
    assert.equal(validateMockBaseUrl('http://127.0.0.1:5392'), 'http://127.0.0.1:5392');
    assert.equal(validateMockBaseUrl('http://localhost:5392/'), 'http://localhost:5392');
  });

  it('拒绝缺失、任何路径（含 /x、/app/..）、查询、hash、凭据、其它协议/主机、缺端口与非法端口', () => {
    const bad: (string | undefined)[] = [
      undefined,
      '',
      'http://127.0.0.1',
      'http://127.0.0.1:5392/x',
      'http://127.0.0.1:5392/app',
      'http://127.0.0.1:5392/app/',
      'http://127.0.0.1:5392/app/..',
      'http://127.0.0.1:5392/../x',
      'http://127.0.0.1:5392//',
      'http://127.0.0.1:5392?x=1',
      'http://127.0.0.1:5392/?x=1',
      'http://127.0.0.1:5392#hash',
      'http://127.0.0.1:5392/#hash',
      'http://user:pw@127.0.0.1:5392',
      'http://127.0.0.1:5392@evil.com:80',
      'https://127.0.0.1:5392',
      'http://example.com:5392',
      'http://127.0.0.1.evil.com:5392',
      'http://localhost.evil.com:5392',
      'http://[::1]:5392',
      'http://0.0.0.0:5392',
      'http://127.0.0.1:65536',
      ' http://127.0.0.1:5392',
      'ftp://127.0.0.1:5392',
    ];
    for (const value of bad) assert.throws(() => validateMockBaseUrl(value), Error, String(value));
  });

  it('请求地址只放行同 origin（含重定向的每一跳），data:/blob:/about: 视为安全', () => {
    const origin = 'http://127.0.0.1:5392';
    assert.equal(isAllowedUrl('http://127.0.0.1:5392/account/tenants?x=1', origin), true);
    assert.equal(isAllowedUrl('http://127.0.0.1:5393/', origin), false);
    assert.equal(isAllowedUrl('http://localhost:5392/', origin), false);
    assert.equal(isAllowedUrl('https://127.0.0.1:5392/', origin), false);
    assert.equal(isAllowedUrl('http://evil.com/', origin), false);
    assert.equal(isAllowedUrl('not a url', origin), false);
    assert.equal(isAllowedUrl('about:blank', origin), true);
    assert.equal(isAllowedUrl('data:text/plain,1', origin), true);
  });
});

describe('命令行 --output', () => {
  it('出现 --output（含 =value 形式）一律抛错', () => {
    assert.throws(() => assertNoOutputArg(['node', 'cli', 'test', '--output', 'x']), /--output/);
    assert.throws(() => assertNoOutputArg(['node', 'cli', 'test', '--output=x']), /--output/);
  });

  it('放行普通参数', () => {
    assert.doesNotThrow(() => assertNoOutputArg(['node', 'cli', 'test', '--list', '-g', 'x', '--reporter=list']));
  });
});

describe('就绪探测', () => {
  async function withServer(handler: (url: string) => { status: number; headers?: Record<string, string> }, run: (origin: string) => Promise<void>) {
    const server: Server = createServer((req, res) => {
      const { status, headers } = handler(req.url ?? '/');
      res.writeHead(status, headers);
      res.end('ok');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as { port: number };
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  }

  it('200 视为就绪', async () => {
    await withServer(() => ({ status: 200 }), (origin) => probeMockOrigin(origin, { timeoutMs: 2000, intervalMs: 50 }));
  });

  it('3xx 立即视为失败，不跟随到其它 origin', async () => {
    for (const status of [301, 302, 307, 308]) {
      await withServer(
        () => ({ status, headers: { location: 'http://example.com/' } }),
        async (origin) => {
          const started = Date.now();
          await assert.rejects(probeMockOrigin(origin, { timeoutMs: 5000, intervalMs: 50 }), /redirect/);
          assert.ok(Date.now() - started < 3000, '3xx 应立即失败而不是等到超时');
        },
      );
    }
  });

  it('非 2xx 与连接失败在超时后报未就绪', async () => {
    await withServer(() => ({ status: 503 }), async (origin) => {
      await assert.rejects(probeMockOrigin(origin, { timeoutMs: 300, intervalMs: 50 }), /not ready: HTTP 503/);
    });
    await assert.rejects(probeMockOrigin('http://127.0.0.1:1', { timeoutMs: 300, intervalMs: 50 }), /not ready/);
  });
});

describe('真实配置（playwright test --list）', () => {
  const cli = join(import.meta.dirname, 'node_modules', '@playwright', 'test', 'cli.js');
  const base = 'http://127.0.0.1:5392';

  function list(config: string, env: Record<string, string | undefined>, extra: string[] = []) {
    const merged: NodeJS.ProcessEnv = { ...process.env, E2E_MOCK_BASE_URL: undefined, ...env };
    return spawnSync(process.execPath, [cli, 'test', '--config', config, '--list', ...extra], {
      cwd: import.meta.dirname,
      env: merged,
      encoding: 'utf8',
      timeout: 120_000,
    });
  }

  it('有效环境：只列出两份专用用例，不读取任何输出目录环境变量', () => {
    const result = list('playwright.mock.tenant.config.ts', { E2E_MOCK_BASE_URL: base, E2E_MOCK_OUTPUT_DIR: join(workDir(), 'ignored') });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /tenant-setting\.spec\.ts/);
    assert.match(result.stdout, /menu-searchable\.spec\.ts/);
    assert.doesNotMatch(result.stdout, /tenant-members\.spec\.ts|user-field-form\.spec\.ts/);
    assert.match(result.stdout, /Total: \d+ tests in 2 files/);
  });

  it('原配置排除这两份专用用例，仍收集既有用例', () => {
    const result = list('playwright.mock.config.ts', {});
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.doesNotMatch(result.stdout, /tenant-setting\.spec\.ts|menu-searchable\.spec\.ts/);
    assert.match(result.stdout, /tenant-members\.spec\.ts/);
    assert.match(result.stdout, /user-field-form\.spec\.ts/);
  });

  it('命令行 --output 被拒绝', () => {
    const result = list('playwright.mock.tenant.config.ts', { E2E_MOCK_BASE_URL: base }, ['--output', join(workDir(), 'cli-out')]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, /Do not pass --output/);
  });

  it('缺失或不是纯 origin（任何路径含 /x、查询、hash、凭据、其它主机）的 E2E_MOCK_BASE_URL 直接失败', () => {
    for (const bad of [undefined, 'http://127.0.0.1:5392/x', 'http://127.0.0.1:5392/app/..', 'http://127.0.0.1:5392?x=1', 'http://127.0.0.1:5392#a', 'http://u:p@127.0.0.1:5392', 'http://example.com:5392']) {
      const result = list('playwright.mock.tenant.config.ts', { E2E_MOCK_BASE_URL: bad });
      assert.notEqual(result.status, 0, String(bad));
      assert.match(result.stderr + result.stdout, /E2E_MOCK_BASE_URL/, String(bad));
    }
  });
});
