/**
 * 列表行底色与彩色文字（C-03）。
 *
 * 行底色优先读取模型中的 RowClass / rowClass 字段（虚拟列，值为语义名），
 * 其次按常见业务状态字段推断；单元格彩色文字支持字段 class 语义名
 * （success/warning/danger/info/muted）与布尔状态。
 */
import type { DataField } from '@newlifex/cube';
import { t } from '@/utils/i18n';

/** 统一的行底色语义类（对应 styles/index.css） */
export const ROW_CLASS_MAP: Record<string, string> = {
  vip: 'row-vip',
  risk: 'row-risk',
  danger: 'row-risk',
  disabled: 'row-disabled',
  muted: 'row-disabled',
  success: 'row-success',
  info: 'row-info',
};

const BOOLEAN_TRUE = new Set([true, 1, '1', 'true', 'True', 'TRUE']);
const BOOLEAN_FALSE = new Set([false, 0, '0', 'false', 'False', 'FALSE']);

function read(record: Record<string, unknown>, name: string): unknown {
  if (!record) return undefined;
  if (name in record) return record[name];
  const lower = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === lower) return record[key];
  }
  return undefined;
}

/** 是否有任意字段（大小写不敏感） */
export function hasField(fields: DataField[], name: string): boolean {
  return fields.some((field) => (field.name ?? '').toLowerCase() === name.toLowerCase());
}

/**
 * 解析行底色类。
 *
 * 1. 模型显式 `RowClass`/`rowClass` 字段；
 * 2. `Deleted` 为真 → 已删除（灰）；
 * 3. `Enable`/`Enabled` 为假 → 停用（灰）；
 * 4. `Vip`/`IsVip`/`MemberLevel`（含 vip/金牌/钻石）→ VIP（暖色）；
 * 5. `Locked`/`LockedOut`/`RiskLevel`（high/danger）→ 风险（红）；
 * 6. `Online` 为假且有该字段 → 不额外着色（避免整个列表发灰）。
 *
 * @param record 行数据
 * @param fields 列表字段（用于判断字段是否存在）
 * @returns class 名；无匹配返回空串
 */
export function resolveRowClass(record: Record<string, unknown>, fields: DataField[] = []): string {
  const explicit = read(record, 'RowClass') ?? read(record, 'rowClass');
  if (explicit !== undefined && explicit !== null && explicit !== '') {
    const key = String(explicit).trim().toLowerCase();
    return ROW_CLASS_MAP[key] ?? `row-${key.replace(/[^\w-]/g, '')}`;
  }

  if (hasField(fields, 'Deleted') && BOOLEAN_TRUE.has(read(record, 'Deleted') as any)) return ROW_CLASS_MAP.disabled;

  for (const name of ['Enable', 'Enabled', 'IsEnabled']) {
    if (!hasField(fields, name)) continue;
    const value = read(record, name);
    if (BOOLEAN_FALSE.has(value as any)) return ROW_CLASS_MAP.disabled;
  }

  for (const name of ['Vip', 'IsVip']) {
    if (hasField(fields, name) && BOOLEAN_TRUE.has(read(record, name) as any)) return ROW_CLASS_MAP.vip;
  }
  const level = read(record, 'MemberLevel') ?? read(record, 'Level');
  if (typeof level === 'string' && /(vip|金牌|钻石|platinum|diamond|gold)/i.test(level)) return ROW_CLASS_MAP.vip;

  for (const name of ['Locked', 'IsLocked', 'LockedOut']) {
    if (hasField(fields, name) && BOOLEAN_TRUE.has(read(record, name) as any)) return ROW_CLASS_MAP.risk;
  }
  const risk = read(record, 'RiskLevel');
  if (typeof risk === 'string' && /(high|danger|critical|高|严重)/i.test(risk)) return ROW_CLASS_MAP.risk;
  if (typeof risk === 'number' && risk >= 2) return ROW_CLASS_MAP.risk;

  return '';
}

const SEMANTIC_CLASSES = new Set(['success', 'warning', 'danger', 'info', 'muted', 'primary']);

/**
 * 解析单元格文字颜色类。
 *
 * 优先使用字段 `class` 中的语义名；否则对布尔状态字段做默认着色
 * （Enable → 成功/次要，Online → 成功/次要，Locked → 危险）。
 *
 * @param field 字段元数据
 * @param record 行数据
 * @returns class 名；无匹配返回空串
 */
export function resolveCellClass(field: DataField, record: Record<string, unknown>): string {
  const declared = (field.class ?? '')
    .split(/\s+/)
    .filter((item) => item)
    .map((item) => (SEMANTIC_CLASSES.has(item) ? `cell-${item}` : item));
  if (declared.length) return declared.join(' ');

  const name = (field.name ?? '').toLowerCase();
  const value = read(record, field.name);
  const truthy = BOOLEAN_TRUE.has(value as any);
  const falsy = BOOLEAN_FALSE.has(value as any);

  if (['enable', 'enabled', 'isenabled'].includes(name)) return truthy ? 'cell-success' : falsy ? 'cell-muted' : '';
  if (['online', 'isonline'].includes(name)) return truthy ? 'cell-success' : falsy ? 'cell-muted' : '';
  if (['locked', 'islocked', 'lockedout'].includes(name)) return truthy ? 'cell-danger' : '';
  if (['deleted', 'isdeleted'].includes(name)) return truthy ? 'cell-muted' : '';
  return '';
}

/**
 * 虚拟列（后端 virtual 标记或前端 preset 写入）的列头文案。
 *
 * @param field 字段元数据
 * @param label 基础文案
 * @param virtualLabel “虚拟”后缀词
 * @returns 列头文案
 */
export function virtualHeader(field: DataField, label: string, virtualLabel = t('list.virtual')): string {
  return field.virtual ? `${label}（${virtualLabel}）` : label;
}

