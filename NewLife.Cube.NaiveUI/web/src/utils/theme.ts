/**
 * 主题（深色模式）持久化与页面应用。
 *
 * Naive UI 的暗色主题由 ConfigProvider 的 theme 决定，本模块只负责偏好读写与根节点标记，
 * 供普通 CSS 与主题变量使用。
 */
const STORAGE_KEY = 'cube.naive.theme';

/** 主题模式：浅色 / 深色 / 跟随系统 */
export type ThemeMode = 'light' | 'dark' | 'auto';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 系统是否深色 */
export function systemPrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 读取主题模式；缺省跟随系统 */
export function loadThemeMode(): ThemeMode {
  const store = storage();
  if (store) {
    const saved = store.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') return saved;
  }
  return 'auto';
}

/** 是否已有用户主动选择的主题（未选择时允许应用站点默认值） */
export function hasThemeModePreference(): boolean {
  const store = storage();
  if (!store) return false;
  const saved = store.getItem(STORAGE_KEY);
  return saved === 'dark' || saved === 'light' || saved === 'auto';
}

/** 将皮肤设置的 DefaultTheme 归一为界面主题模式；system 映射为 auto */
export function normalizeDefaultTheme(value: unknown): ThemeMode | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'auto' || text === 'system') return 'auto';
  if (text === 'light' || text === 'dark') return text;
  return null;
}

/** 保存主题模式 */
export function saveThemeMode(mode: ThemeMode): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

/** 主题模式 → 是否深色 */
export function resolveDarkMode(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemPrefersDark();
}

/** 读取主题偏好；缺省跟随系统 */
export function loadDarkMode(): boolean {
  return resolveDarkMode(loadThemeMode());
}

/** 保存主题偏好 */
export function saveDarkMode(dark: boolean): void {
  saveThemeMode(dark ? 'dark' : 'light');
}

/**
 * 应用主题标记到根节点（供样式与嵌入内容使用）。
 *
 * @param dark 是否深色
 * @param target 目标元素，默认 document.documentElement
 */
export function applyDarkMode(dark: boolean, target?: HTMLElement | null): void {
  const el = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!el) return;
  if (dark) el.setAttribute('data-theme', 'dark');
  else el.setAttribute('data-theme', 'light');
  el.style.colorScheme = dark ? 'dark' : 'light';
}
