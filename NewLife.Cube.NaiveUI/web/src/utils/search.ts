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
import { isPlainNumericSearch, resolveMapSearchPlan, type SearchField } from './mapSearch';

/** 是否关键字字段 */
export function isKeywordField(field: DataField): boolean {
  const name = (field.name ?? '').toLowerCase();
  return field.kind === 'keyword' || name === 'q' || name === 'keyword';
}

/** 是否区间字段 */
export function isRangeField(field: DataField): field is DataField & { end: string } {
  return field.kind === 'range' && !!field.end;
}

/** 是否用户关联字段（大基数，远程模糊选择，提交用户编号） */
export function isUserField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'user';
}

/**
 * 拆分关键字字段与普通条件字段。
 *
 * 关键字框单独放在动作区、紧邻搜索按钮且不显示标签，因此不能再进入条件栅格。
 *
 * @param fields 搜索字段元数据
 * @returns keyword 为第一个关键字字段（没有则 undefined），conditions 为其余条件字段
 */
export function splitSearchFields(fields: DataField[]): { keyword?: DataField; conditions: DataField[] } {
  let keyword: DataField | undefined;
  const conditions: DataField[] = [];
  for (const field of fields) {
    if (isKeywordField(field)) {
      keyword ??= field;
      continue;
    }
    conditions.push(field);
  }
  return { keyword, conditions };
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
  | 'user'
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
  | 'map'
  | 'none'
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

  // 大基数关联（用户等）：远程模糊选择，优先于 dataSource / CLR 类型判定
  if (isUserField(field)) return 'user';
  if (itemType.startsWith('area') || (field.name ?? '').toLowerCase().startsWith('area')) return 'area';
  if (itemType.startsWith('timespan')) return 'timeSpan';
  if (field.lovCode) return isMultiField(field) ? 'lovMulti' : 'lov';
  if (itemType === 'multipleselect' || itemType === 'checkbox' || itemType === 'checkboxes' || itemType === 'lovtablemulti') {
    return 'multi';
  }
  if (hasSource || ['select', 'singleselect', 'radio', 'lovtable'].includes(itemType)) {
    return isMultiField(field) ? 'multi' : 'select';
  }

  // 关联表字段（`mapField` + `mapProvider`）：大基数按远程模糊选择，小表已由 dataSource 覆盖；
  // 无候选来源时按约定隐藏（`none`），而不是退化成数字区间
  const mapPlan = resolveMapSearchPlan(field as SearchField);
  if (mapPlan.kind === 'remote') return 'map';
  if (mapPlan.kind === 'hidden') return 'none';

  if (typeName === 'boolean' || typeName === 'bool' || itemType === 'boolean') return 'boolean';
  if (typeName === 'datetime' || typeName === 'datetimeoffset' || itemType === 'datetime') return 'datetime';
  if (typeName === 'date' || typeName === 'dateonly' || itemType === 'date') return 'date';
  if (typeName === 'time' || itemType === 'time') return 'date';
  if (
    ['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float'].includes(typeName) ||
    ['number', 'money', 'percent', 'percentage', 'gmk'].includes(itemType)
  ) {
    // 显式声明数值控件的列仍按数值查询；裸数值列（无 itemType、无数据源、无映射）
    // 区间查询对运维无意义，按约定不渲染该搜索项
    return isPlainNumericSearch(field as SearchField) ? 'none' : 'number';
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
  if (isUserField(field)) return t('search.userHint');
  const label = field.displayName || field.name;
  // 关联字段远程检索：提示「输入关键字搜索 xxx」，与远程选择的交互一致
  if (searchControlOf(field) === 'map') return t('search.mapHint', label);
  if (field.typeName === 'Boolean') return t('search.select', label);
  if (field.dataSource && Object.keys(field.dataSource).length > 0) return t('search.select', label);
  if (isRangeField(field)) return t('search.select', label);
  return t('search.enter', label);
}

/** 是否有任何搜索条件 */
export function hasSearchConditions(params: Record<string, unknown>): boolean {
  return Object.keys(params).length > 0;
}

/**
 * 搜索区实际渲染的条件字段。
 *
 * 剔除 `none`（按约定不渲染的裸数值列）与 `unavailable`（候选地址全部不可用的关联字段），
 * 避免留下只有标签没有控件的空列；关键字字段单独由关键字框处理。
 *
 * @param fields 搜索字段元数据
 * @param unavailable 已确认不可用的关联字段名（大小写不敏感）
 * @returns 需要渲染的条件字段
 */
export function visibleConditionFields(fields: DataField[], unavailable: ReadonlySet<string> = new Set()): DataField[] {
  const { conditions } = splitSearchFields(fields);
  return conditions.filter((field) => {
    if (searchControlOf(field) === 'none') return false;
    return !unavailable.has(field.name.toLowerCase());
  });
}
