/**
 * 壳层布局偏好（B-07）。
 *
 * 支持左右布局（侧栏 + 内容）与上下布局（顶栏水平菜单 + 内容），
 * 写入 localStorage，刷新后保持。
 */
const STORAGE_KEY = 'cube.naive.layout';

/** 布局模式 */
export type LayoutMode = 'sider' | 'top';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取布局偏好；缺省左右布局 */
export function loadLayoutMode(): LayoutMode {
  try {
    return storage()?.getItem(STORAGE_KEY) === 'top' ? 'top' : 'sider';
  } catch {
    return 'sider';
  }
}

/** 保存布局偏好 */
export function saveLayoutMode(mode: LayoutMode): void {
  try {
    storage()?.setItem(STORAGE_KEY, mode === 'top' ? 'top' : 'sider');
  } catch {
    /* 存储不可用时忽略 */
  }
}
