/**
 * 搜索参数构建。
 *
 * 后端 /meta 下发的 search 字段约定：
 * - kind=keyword：统一关键字框（字段名通常是 q）
 * - kind=range：区间搜索，start 字段名即字段 name，end 为区间结束参数名
 * - 其它：普通条件（枚举 / 布尔 / 文本）
 *
 * 空值（null/undefined/空串/空数组）一律不提交，避免后端把空条件当过滤。
 */
import type { DataField } from '@newlifex/cube';
import { t } from './i18n';

/** 是否关键字字段 */
export function isKeywordField(field: DataField): boolean {
  const name = (field.name ?? '').toLowerCase();
  return field.kind === 'keyword' || name === 'q' || name === 'keyword';
}

/** 是否区间字段 */
export function isRangeField(field: DataField): field is DataField & { end: string } {
  return field.kind === 'range' && !!field.end;
}

/** 值是否为空（用于剔除空条件） */
export function isEmptySearchValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * 从搜索表单构建请求参数。
 *
 * 多选值统一转为逗号串（后端 SplitAsInt / Split 兼容）；
 * 布尔 false 属于有效条件，只有 null/undefined/空串/空数组会被剔除。
 *
 * @param fields 搜索字段元数据
 * @param form 搜索表单模型
 * @returns 请求参数；区间字段同时产出 start/end 两个参数
 */
export function buildSearchParams(
  fields: DataField[],
  form: Record<string, unknown>,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const rangeEnds = new Set<string>();

  for (const field of fields) {
    if (isRangeField(field)) {
      const start = form[field.name];
      const end = form[field.end];
      if (!isEmptySearchValue(start)) params[field.name] = normalizeSearchValue(start);
      if (!isEmptySearchValue(end)) params[field.end] = normalizeSearchValue(end);
      rangeEnds.add(field.end);
      continue;
    }
    const value = form[field.name];
    if (isEmptySearchValue(value)) continue;
    params[field.name] = normalizeSearchValue(value);
  }

  // 区间结束值可能未出现在字段列表中（防御性剔除残留空值）
  for (const key of rangeEnds) {
    if (isEmptySearchValue(params[key])) delete params[key];
  }
  return params;
}

/** 搜索值归一：数组 → 逗号串，字符串去首尾空白 */
export function normalizeSearchValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    const list = value.map((item) => String(item).trim()).filter(Boolean);
    return list.join(',');
  }
  return typeof value === 'string' ? value.trim() : value;
}

/** 搜索控件类型（按 lovCode/dataSource 优先于 CLR 类型判定） */
export type SearchControl =
  | 'keyword'
  | 'range'
  | 'boolean'
  | 'select'
  | 'multi'
  | 'lov'
  | 'lovMulti'
  | 'area'
  | 'date'
  | 'datetime'
  | 'timeSpan'
  | 'number'
  | 'text';

/** 字段是否多选（只认可信来源，避免名称以 s 结尾被误判） */
export function isMultiField(field: DataField): boolean {
  if (field.multiple === true) return true;
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return ['multipleselect', 'checkbox', 'checkboxes', 'lovtablemulti'].includes(itemType);
}

/** 判定搜索控件类型 */
export function searchControlOf(field: DataField): SearchControl {
  if (isKeywordField(field)) return 'keyword';
  if (isRangeField(field)) return 'range';

  const itemType = (field.itemType ?? '').trim().toLowerCase();
  const typeName = (field.typeName ?? '').toLowerCase();
  const hasSource = !!field.dataSource && Object.keys(field.dataSource).length > 0;

  if (itemType.startsWith('area') || (field.name ?? '').toLowerCase().startsWith('area')) return 'area';
  if (itemType.startsWith('timespan')) return 'timeSpan';
  if (field.lovCode) return isMultiField(field) ? 'lovMulti' : 'lov';
  if (itemType === 'multipleselect' || itemType === 'checkbox' || itemType === 'checkboxes' || itemType === 'lovtablemulti') {
    return 'multi';
  }
  if (hasSource || ['select', 'singleselect', 'radio', 'lovtable'].includes(itemType)) {
    return isMultiField(field) ? 'multi' : 'select';
  }
  if (typeName === 'boolean' || typeName === 'bool' || itemType === 'boolean') return 'boolean';
  if (typeName === 'datetime' || typeName === 'datetimeoffset' || itemType === 'datetime') return 'datetime';
  if (typeName === 'date' || typeName === 'dateonly' || itemType === 'date') return 'date';
  if (typeName === 'time' || itemType === 'time') return 'date';
  if (
    ['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float'].includes(typeName) ||
    ['number', 'money', 'percent', 'percentage', 'gmk'].includes(itemType)
  ) {
    return 'number';
  }
  return 'text';
}

/** 搜索条件描述（删除全部确认用） */
export function summarizeSearch(params: Record<string, unknown>): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (key === 'sort' || key === 'desc' || isEmptySearchValue(value)) continue;
    lines.push(`${key} = ${value}`);
  }
  return lines;
}

/** 是否包含有效业务查询条件（不含排序） */
export function hasActiveSearch(params: Record<string, unknown>): boolean {
  return Object.keys(params).some((key) => key !== 'sort' && key !== 'desc' && !isEmptySearchValue(params[key]));
}

/** 已启用条件数量 */
export function countActiveSearch(fields: DataField[], form: Record<string, unknown>): number {
  return Object.keys(buildSearchParams(fields, form)).length;
}

/** 关键字输入占位符（走词表，随界面语言切换） */
export function searchPlaceholder(field: DataField): string {
  if (isKeywordField(field)) return t('list.keywordPlaceholder');
  const label = field.displayName || field.name;
  if (field.typeName === 'Boolean') return t('search.select', label);
  if (field.dataSource && Object.keys(field.dataSource).length > 0) return t('search.select', label);
  if (isRangeField(field)) return t('search.select', label);
  return t('search.enter', label);
}

/** 是否有任何搜索条件 */
export function hasSearchConditions(params: Record<string, unknown>): boolean {
  return Object.keys(params).length > 0;
}
