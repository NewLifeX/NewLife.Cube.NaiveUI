/**
 * 界面语言偏好。
 *
 * 服务端按 Accept-Language 解析请求语言（菜单、元数据与运行时消息随语言变化），
 * 选择结果写入 localStorage，由 API 客户端统一附加请求头；界面静态文案由 i18n 词表即时切换。
 */
const STORAGE_KEY = 'cube.naive.lang';

/** 从右到左书写的语言前缀 */
const RTL_PREFIXES = ['ar', 'he', 'iw', 'fa', 'ur', 'ps', 'sd', 'yi'];

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取已保存的语言；未设置返回空串 */
export function loadLanguage(): string {
  const store = storage();
  if (!store) return '';
  try {
    return store.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** 保存语言偏好 */
export function saveLanguage(language: string): void {
  const store = storage();
  if (!store) return;
  try {
    if (language) store.setItem(STORAGE_KEY, language);
    else store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** 附加到 API 请求的语言头；未选择时返回空对象（交给浏览器 Accept-Language） */
export function languageHeaders(): Record<string, string> {
  const language = loadLanguage();
  return language ? { 'Accept-Language': language } : {};
}

/** 归一化语言代码（大小写与下划线兼容，如 zh_cn → zh-CN） */
export function normalizeLanguageCode(language?: string | null): string {
  const text = (language ?? '').trim().replace(/_/g, '-');
  if (!text) return '';
  const [main, region] = text.split('-');
  const lower = main.toLowerCase();
  return region ? `${lower}-${region.toUpperCase()}` : lower;
}

/** 浏览器首选语言（优先站点内置语言，回退浏览器第一个语言） */
export function detectBrowserLanguage(): string {
  try {
    const list = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
    for (const item of list) {
      const code = normalizeLanguageCode(item);
      if (!code) continue;
      if (['zh-CN', 'zh-TW', 'en-US', 'ar-SA'].includes(code)) return code;
      const lower = code.toLowerCase();
      if (lower.startsWith('zh-hant') || lower === 'zh-hk' || lower === 'zh-mo') return 'zh-TW';
      if (code.startsWith('zh')) return 'zh-CN';
      if (code.startsWith('en')) return 'en-US';
      if (code.startsWith('ar')) return 'ar-SA';
      return code;
    }
  } catch {
    /* 无浏览器环境 */
  }
  return 'zh-CN';
}

/** 是否从右到左语言 */
export function isRtlLanguage(language?: string | null): boolean {
  const code = normalizeLanguageCode(language).toLowerCase();
  if (!code) return false;
  return RTL_PREFIXES.some((prefix) => code === prefix || code.startsWith(`${prefix}-`));
}

/**
 * 应用语言与书写方向到 html 根节点。
 *
 * @param language 语言代码
 */
export function applyDocumentLanguage(language: string): void {
  if (typeof document === 'undefined') return;
  const code = normalizeLanguageCode(language) || 'zh-CN';
  const root = document.documentElement;
  root.setAttribute('lang', code);
  root.setAttribute('dir', isRtlLanguage(code) ? 'rtl' : 'ltr');
}
