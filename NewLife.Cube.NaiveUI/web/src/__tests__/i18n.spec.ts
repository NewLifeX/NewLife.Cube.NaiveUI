import { afterEach, describe, expect, it, vi } from 'vitest';
import { isRtlLanguage, normalizeLanguageCode, detectBrowserLanguage } from '@/utils/language';
import { isRtl, setLanguage, t } from '@/utils/i18n';

afterEach(() => {
  vi.unstubAllGlobals();
  setLanguage('zh-CN');
});

describe('语言代码与方向', () => {
  it('归一化大小写与下划线', () => {
    expect(normalizeLanguageCode('ZH_cn')).toBe('zh-CN');
    expect(normalizeLanguageCode('en')).toBe('en');
    expect(normalizeLanguageCode('')).toBe('');
  });

  it('RTL 语言识别', () => {
    expect(isRtlLanguage('ar-SA')).toBe(true);
    expect(isRtlLanguage('he-IL')).toBe(true);
    expect(isRtlLanguage('zh-CN')).toBe(false);
  });
});

describe('词表即时切换', () => {
  it('切换语言后静态文案立即变化', () => {
    setLanguage('zh-CN');
    expect(t('common.search')).toBe('搜索');
    setLanguage('en-US');
    expect(t('common.search')).toBe('Search');
    setLanguage('zh-TW');
    expect(t('common.search')).toBe('搜尋');
    expect(t('common.selected', 3)).toBe('已選 3 項');
  });

  it('阿拉伯语切换后 RTL 标记生效', () => {
    setLanguage('ar-SA');
    expect(isRtl.value).toBe(true);
    expect(t('nav.home')).toBe('الرئيسية');
  });

  it('缺失键回退到 en-US / zh-CN / 键名', () => {
    setLanguage('ar-SA');
    expect(t('admin.coreConfig')).toBe('Core settings');
    expect(t('missing.key')).toBe('missing.key');
  });

  it('浏览器语言检测在无 navigator 时回退 zh-CN', () => {
    // CI runner 的 navigator.language 是 en-US；这里显式模拟“无 navigator”，避免环境依赖
    vi.stubGlobal('navigator', undefined);
    expect(detectBrowserLanguage()).toBe('zh-CN');
  });
});
