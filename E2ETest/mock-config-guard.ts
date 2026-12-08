/**
 * 全接口 mock E2E 的安全守卫（纯函数，无 Playwright 依赖，可用 `node --test mock-config-guard.test.ts` 直接测试）。
 *
 * 设计原则：失败关闭、尽量简单。只允许访问本机回环地址上的前端服务；产物目录由配置自己 mkdtemp 创建，
 * 不接受任何用户指定的输出路径。
 */
import { get } from 'node:http';

/**
 * 校验 E2E_MOCK_BASE_URL：必须是纯 origin。
 *
 * 协议 http:，主机仅 localhost 或 127.0.0.1，必须带端口，pathname 为 '/'，无 search/hash/凭据，
 * 且 `new URL(x).origin` 与去掉末尾单个 `/` 后的输入完全相等。
 *
 * @param raw 环境变量原值
 * @returns 规范化 origin，如 `http://127.0.0.1:5392`
 */
export function validateMockBaseUrl(raw: string | undefined): string {
  if (!raw) throw new Error('E2E_MOCK_BASE_URL is required; the mock config never starts the real .NET backend.');
  const bad = (reason: string) =>
    new Error(`E2E_MOCK_BASE_URL must be a plain origin like http://127.0.0.1:5392 (${reason}), got: ${raw}`);

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw bad('not a valid URL');
  }
  if (url.protocol !== 'http:') throw bad('protocol must be http:');
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw bad('host must be localhost or 127.0.0.1');
  if (!url.port) throw bad('an explicit port is required');
  if (url.username || url.password) throw bad('credentials are not allowed');
  if (url.pathname !== '/') throw bad('path must be /');
  if (url.search || url.hash) throw bad('query/hash are not allowed');
  const input = raw.endsWith('/') ? raw.slice(0, -1) : raw;
  if (url.origin !== input) throw bad('input must equal its origin');
  return url.origin;
}

/** 请求地址是否属于允许的 origin；data:/blob:/about: 不产生网络访问，视为安全 */
export function isAllowedUrl(url: string, origin: string): boolean {
  if (/^(data|blob|about):/i.test(url)) return true;
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

/**
 * 拒绝命令行 `--output`：产物目录只能由配置自己创建的全新临时目录决定，避免清空已有目录。
 *
 * @param argv 进程参数
 */
export function assertNoOutputArg(argv: readonly string[]): void {
  if (argv.some((arg) => arg === '--output' || arg.startsWith('--output='))) {
    throw new Error('Do not pass --output: the mock config always writes to its own fresh temp directory.');
  }
}

/**
 * 就绪探测：只用 Node `http.get`（不跟随重定向），3xx 一律视为失败。
 *
 * 连接失败或其它非 2xx 会在超时前重试，直到前端服务就绪；仅用于已通过 validateMockBaseUrl 的回环 origin。
 *
 * @param origin 已校验的 origin
 * @param options.timeoutMs 总等待时间
 * @param options.intervalMs 重试间隔
 */
export async function probeMockOrigin(origin: string, options: { timeoutMs?: number; intervalMs?: number } = {}): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const intervalMs = options.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not started';

  for (;;) {
    const status = await new Promise<number | string>((resolve) => {
      const request = get(`${origin}/`, { timeout: Math.min(5000, timeoutMs) }, (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
      request.on('timeout', () => request.destroy(new Error('timeout')));
      request.on('error', (error) => resolve(error.message || 'connection error'));
    });
    if (typeof status === 'number') {
      if (status >= 300 && status < 400) throw new Error(`${origin}/ answered with a redirect (${status}); redirects are not allowed for the mock origin.`);
      if (status >= 200 && status < 300) return;
      lastError = `HTTP ${status}`;
    } else {
      lastError = status;
    }
    if (Date.now() >= deadline) throw new Error(`Mock origin ${origin} is not ready: ${lastError}`);
    await new Promise((done) => setTimeout(done, intervalMs));
  }
}
