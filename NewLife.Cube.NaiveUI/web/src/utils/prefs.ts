/**
 * 列设置（显隐 / 顺序）本地持久化。
 *
 * 保存到 localStorage，按页面路径隔离；格式：
 * `{ hidden: string[], order: string[] }`，字段名大小写不敏感。
 */
import type { DataField } from '@newlifex/cube';

/** 列偏好 */
export interface ColumnPrefs {
  /** 隐藏的列（字段名） */
  hidden: string[];
  /** 列顺序（字段名） */
  order: string[];
  /** 固定在左侧的列（字段名）。缺省表示未设置 */
  fixed?: string[];
  /** 固定在右侧的列（字段名）。缺省表示未设置 */
  fixedRight?: string[];
}

const STORAGE_PREFIX = 'cube.naive.columns.';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取列偏好；无记录返回空偏好 */
export function loadColumnPrefs(path: string): ColumnPrefs {
  const store = storage();
  if (!store || !path) return { hidden: [], order: [] };
  try {
    const raw = store.getItem(STORAGE_PREFIX + path);
    if (!raw) return { hidden: [], order: [] };
    const parsed = JSON.parse(raw) as Partial<ColumnPrefs>;
    const prefs: ColumnPrefs = {
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden.map(String) : [],
      order: Array.isArray(parsed.order) ? parsed.order.map(String) : [],
    };
    if (Array.isArray(parsed.fixed)) prefs.fixed = parsed.fixed.map(String);
    if (Array.isArray(parsed.fixedRight)) prefs.fixedRight = parsed.fixedRight.map(String);
    return prefs;
  } catch {
    return { hidden: [], order: [] };
  }
}

/** 保存列偏好 */
export function saveColumnPrefs(path: string, prefs: ColumnPrefs): void {
  const store = storage();
  if (!store || !path) return;
  try {
    store.setItem(STORAGE_PREFIX + path, JSON.stringify(prefs));
  } catch {
    /* 存储不可用时忽略 */
  }
}

/** 清除列偏好 */
export function clearColumnPrefs(path: string): void {
  const store = storage();
  if (!store || !path) return;
  try {
    store.removeItem(STORAGE_PREFIX + path);
  } catch {
    /* ignore */
  }
}

/**
 * 应用列偏好：先按 order 排序，再按 hidden 设置 visible。
 *
 * @param fields 原始字段
 * @param prefs 列偏好
 * @returns 新数组
 */
export function applyColumnPrefs(fields: DataField[], prefs: ColumnPrefs): DataField[] {
  if (!fields.length) return [];
  const lower = (text: string) => text.toLowerCase();
  const hidden = new Set((prefs.hidden ?? []).map(lower));
  const fixedLeft = new Set((prefs.fixed ?? []).map(lower));
  const fixedRight = new Set((prefs.fixedRight ?? []).map(lower));
  // 只要用户保存过列顺序，隐藏与固定就以用户选择为准，允许重新打开元数据默认隐藏列并取消默认固定
  const savedOrder = (prefs.order ?? []).length > 0;

  let result: DataField[] = fields.map((field) => {
    const key = lower(field.name);
    let fixed = field.fixed;
    if (savedOrder) {
      fixed = fixedLeft.has(key) ? 'left' : fixedRight.has(key) ? 'right' : undefined;
    } else if (fixedLeft.has(key)) {
      fixed = 'left';
    } else if (fixedRight.has(key)) {
      fixed = 'right';
    }
    return {
      ...field,
      visible: savedOrder ? !hidden.has(key) : field.visible !== false && !hidden.has(key),
      fixed,
    };
  });

  if (prefs.order?.length) {
    const byName = new Map(result.map((field) => [lower(field.name), field]));
    const ordered: DataField[] = [];
    for (const name of prefs.order) {
      const field = byName.get(lower(name));
      if (!field) continue;
      ordered.push(field);
      byName.delete(lower(name));
    }
    for (const field of result) {
      if (byName.has(lower(field.name))) ordered.push(field);
    }
    result = ordered;
  }

  return result;
}

/** 由字段列表与隐藏集合构建偏好 */
export function buildColumnPrefs(fields: DataField[], hiddenNames: string[]): ColumnPrefs {
  const hidden = new Set(hiddenNames.map((name) => name.toLowerCase()));
  return {
    hidden: fields.filter((field) => hidden.has(field.name.toLowerCase())).map((field) => field.name),
    order: fields.map((field) => field.name),
    fixed: fields.filter((field) => field.fixed === 'left').map((field) => field.name),
    fixedRight: fields.filter((field) => field.fixed === 'right').map((field) => field.name),
  };
}

/** 默认可见字段（列表字段中 visible !== false） */
export function visibleFields(fields: DataField[]): DataField[] {
  return fields.filter((field) => field.visible !== false);
}
