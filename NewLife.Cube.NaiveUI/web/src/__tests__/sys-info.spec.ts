import { describe, expect, it } from 'vitest';
import homeSource from '@/views/home/index.vue?raw';
import specialSource from '@/views/admin/SpecialPage.vue?raw';

/**
 * SPA-55n 约定项回归：系统信息页不设独立「系统诊断」按钮，服务器信息页不提供内存回收与重启。
 *
 * 这两个页面在皮肤里是整页自定义视图（元数据表达不了会话/缓存/进程模块），
 * 只能靠源码扫描守住约定，避免以后又被顺手加回一个按钮。
 */
function visibleMarkup(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('SPA-55n 系统与服务器信息页约定', () => {
  it('首页（系统信息）不提供独立的系统诊断按钮，诊断统一交给 AI 助手', () => {
    const markup = visibleMarkup(homeSource);
    // AI 诊断按钮属于 AI 助手入口，允许存在；独立「系统诊断」按钮不允许
    expect(markup).not.toMatch(/系统诊断/);
    expect(markup).not.toMatch(/admin\.systemDiagnose/);
  });

  it('服务器信息页不提供内存回收与重启系统', () => {
    const markup = visibleMarkup(specialSource);
    expect(markup).not.toMatch(/内存回收|释放内存|重启系统|回收内存/);
    expect(markup).not.toMatch(/admin\.(gc|restart|releaseMemory)[A-Za-z]*/);
  });
});
