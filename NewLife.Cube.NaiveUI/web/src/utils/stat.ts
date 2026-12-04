/**
 * 列表统计行（C-11）：后端未返回 `stat` 时按当前页数据本地汇总。
 *
 * 仅汇总数值列；百分比列取平均值，其余取合计。主键列不参与汇总，
 * 由表格首列显示“总计”。无任何数值列时返回 null，避免出现空统计行。
 */
import type { DataField } from '@newlifex/cube';

const NUMERIC_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte',
  'single', 'double', 'decimal', 'float', 'money',
]);

const PERCENT_TYPES = new Set(['percent', 'percentage']);

/** 是否为可汇总的数值列 */
export function isStatNumericField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  const itemType = (field.itemType ?? '').toLowerCase();
  return NUMERIC_TYPES.has(type) || NUMERIC_TYPES.has(itemType) || PERCENT_TYPES.has(itemType);
}

/**
 * 按当前页数据构建统计对象。
 *
 * @param fields 列表字段
 * @param rows 当前页数据
 * @param pkField 主键字段名（可省略）
 * @returns 以字段名为键的统计值；没有数值列时返回 null
 */
export function buildLocalStat(
  fields: DataField[],
  rows: Record<string, unknown>[],
  pkField = '',
): Record<string, number> | null {
  if (!rows.length) return null;
  const targets = fields.filter(
    (field) => isStatNumericField(field) && field.name.toLowerCase() !== pkField.toLowerCase(),
  );
  if (!targets.length) return null;

  const stat: Record<string, number> = {};
  for (const field of targets) {
    const values: number[] = [];
    for (const row of rows) {
      const raw = row[field.name] ?? Object.entries(row).find(([key]) => key.toLowerCase() === field.name.toLowerCase())?.[1];
      if (raw === null || raw === undefined || raw === '') continue;
      const value = Number(raw);
      if (Number.isFinite(value)) values.push(value);
    }
    if (!values.length) continue;
    const itemType = (field.itemType ?? '').toLowerCase();
    stat[field.name] = PERCENT_TYPES.has(itemType)
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : values.reduce((sum, value) => sum + value, 0);
  }
  return Object.keys(stat).length ? stat : null;
}
