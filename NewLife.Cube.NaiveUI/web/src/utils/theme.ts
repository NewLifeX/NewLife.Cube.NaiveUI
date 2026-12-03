/**
 * 主题（深色模式）持久化与页面应用。
 *
 * Naive UI 的暗色主题由 ConfigProvider 的 theme 决定，本模块只负责偏好读写与根节点标记，
 * 供普通 CSS 与主题变量使用。
 */
const STORAGE_KEY = 'cube.naive.theme';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取主题偏好；缺省跟随系统 */
export function loadDarkMode(): boolean {
  const store = storage();
  if (store) {
    const saved = store.getItem(STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  }
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 保存主题偏好 */
export function saveDarkMode(dark: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, dark ? 'dark' : 'light');
  } catch {
    /* ignore */
  }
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
