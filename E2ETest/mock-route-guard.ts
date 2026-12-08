import { expect, type Page } from '@playwright/test';
import { isAllowedUrl } from './mock-config-guard.ts';

/**
 * mock 用例的 origin 守卫与文档标记。
 *
 * - 所有请求的 URL origin 若不等于 E2E_MOCK_BASE_URL 的 origin，一律中止并记录，主框架导航到其它 origin 记为违规；
 *   用例结束时断言违规为空（浏览器网络栈自行发起、route 拦截不到的重定向第二跳，依赖回环端口上只有本测试
 *   启动的静态服务这一前提，不再额外防护）；
 * - 文档标记：向每个 XHR 追加 `X-E2E-Doc: n`（n 为本标签页内文档加载序号，整页刷新后递增），
 *   mock 据此区分“刷新前”和“刷新后”的请求，而不是靠请求序号或到达顺序猜测。
 */

const violations = new WeakMap<Page, string[]>();

/**
 * 注册 origin 守卫：用 context.route 检查所有请求，URL origin 不等于基址 origin 一律 abort 并记录；
 * 主框架导航到其它 origin 同样记为违规。
 *
 * 页面级 route（mock 处理函数）先于 context.route 执行，其中对“非基址 origin”的请求要 `route.fallback()`，
 * 才会落到这里被中止。
 */
export function installOriginGuard(page: Page, origin: string): void {
  const list: string[] = [];
  violations.set(page, list);

  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && !isAllowedUrl(frame.url(), origin)) list.push(`navigated: ${frame.url()}`);
  });

  void page.context().route('**/*', async (route) => {
    const url = route.request().url();
    if (isAllowedUrl(url, origin)) return route.fallback();
    list.push(`blocked: ${url}`);
    return route.abort('blockedbyclient');
  });
}

/** 页面上已记录的违规（跨 origin 请求/导航） */
export function originViolations(page: Page): string[] {
  return violations.get(page) ?? [];
}

/** 用例结束时调用：不允许出现任何跨 origin 请求或导航 */
export function expectNoOriginViolations(page: Page): void {
  expect(originViolations(page)).toEqual([]);
}

/** 追加文档标记，整页刷新后序号递增；序号存放在 sessionStorage，随标签页保留 */
export async function installDocMarker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const key = '__e2e_doc';
    const doc = Number(sessionStorage.getItem(key) ?? '0') + 1;
    sessionStorage.setItem(key, String(doc));
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      (open as (...a: unknown[]) => void).apply(this, args);
      this.setRequestHeader('X-E2E-Doc', String(doc));
    } as typeof XMLHttpRequest.prototype.open;
  });
}
