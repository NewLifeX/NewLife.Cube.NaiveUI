import { afterEach, describe, expect, it, vi } from 'vitest';
import { isRtlLanguage, normalizeLanguageCode, detectBrowserLanguage } from '@/utils/language';
import {
  applySiteLanguage,
  canSwitchLanguage,
  currentLanguage,
  isRtl,
  resolveSelectableLanguages,
  resolveSiteLanguage,
  setLanguage,
  t,
} from '@/utils/i18n';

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

describe('站点语言策略', () => {
  const bilingual = {
    current: 'en-US',
    default: 'zh-CN',
    options: [{ name: 'zh-CN' }, { name: 'en-US' }],
  };

  it('白名单收窄到已实现词表，空交集回退全部内建语言', () => {
    expect(resolveSelectableLanguages(bilingual).map((item) => item.name)).toEqual(['zh-CN', 'en-US']);
    expect(resolveSelectableLanguages({ options: [{ name: 'ja-JP' }] })).toHaveLength(4);
    expect(resolveSelectableLanguages(null)).toHaveLength(4);
  });

  it('本地选择在白名单内优先，否则按 current/default/浏览器回退', () => {
    expect(resolveSiteLanguage(bilingual, 'zh-CN')).toBe('zh-CN');
    expect(resolveSiteLanguage(bilingual, 'zh-TW')).toBe('en-US');
    expect(resolveSiteLanguage(bilingual, '')).toBe('en-US');
    expect(resolveSiteLanguage({ ...bilingual, current: undefined, default: 'zh-CN' }, '')).toBe('zh-CN');
  });

  it('锁定语言忽略本地选择，并单语言或 allowSwitch=false 时禁止切换', () => {
    expect(resolveSiteLanguage({ ...bilingual, locked: true }, 'zh-CN')).toBe('en-US');
    expect(canSwitchLanguage(bilingual)).toBe(true);
    expect(canSwitchLanguage({ ...bilingual, allowSwitch: false })).toBe(false);
    expect(canSwitchLanguage({ ...bilingual, locked: true })).toBe(false);
    expect(canSwitchLanguage({ options: [{ name: 'zh-CN' }, { name: 'ja-JP' }] })).toBe(false);
  });

  it('应用站点语言会切换界面词表而不强制保存自动解析结果', () => {
    applySiteLanguage(bilingual);
    expect(currentLanguage.value).toBe('en-US');
    expect(t('common.search')).toBe('Search');
  });
});
