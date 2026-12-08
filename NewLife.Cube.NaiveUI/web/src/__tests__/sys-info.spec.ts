import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * SPA-55n 约定项回归：系统信息页不设独立「系统诊断」按钮，服务器信息页不提供内存回收与重启。
 *
 * 这两个页面在皮肤里是整页自定义视图（元数据表达不了会话/缓存/进程模块），
 * 只能靠源码扫描守住约定，避免以后又被顺手加回一个按钮。
 */
function readSource(relative: string): string {
  return readFileSync(resolve(process.cwd(), relative), 'utf8');
}

/** 源码中的界面文案（剥离注释），只扫描真正渲染给用户的部分 */
function visibleMarkup(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('SPA-55n 系统与服务器信息页约定', () => {
  it('首页（系统信息）不提供独立的系统诊断按钮，诊断统一交给 AI 助手', () => {
    const markup = visibleMarkup(readSource('src/views/home/index.vue'));
    // AI 诊断按钮属于 AI 助手入口，允许存在；独立「系统诊断」按钮不允许
    expect(markup).not.toMatch(/系统诊断/);
    expect(markup).not.toMatch(/admin\.systemDiagnose/);
  });

  it('服务器信息页不提供内存回收与重启系统', () => {
    const markup = visibleMarkup(readSource('src/views/admin/SpecialPage.vue'));
    expect(markup).not.toMatch(/内存回收|释放内存|重启系统|回收内存/);
    expect(markup).not.toMatch(/admin\.(gc|restart|releaseMemory)[A-Za-z]*/);
  });
});
