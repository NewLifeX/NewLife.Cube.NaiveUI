import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildLocalStat, isStatNumericField } from '@/utils/stat';

const field = (patch: Partial<DataField>): DataField => ({ name: 'Value', typeName: 'Int32', ...patch });

describe('列表统计行', () => {
  it('数值列求和，百分比列取平均，主键不参与', () => {
    const fields = [
      field({ name: 'Id', typeName: 'Int32', primaryKey: true }),
      field({ name: 'Amount', typeName: 'Decimal' }),
      field({ name: 'Rate', typeName: 'Double', itemType: 'percent' }),
      field({ name: 'Name', typeName: 'String' }),
    ];
    const rows = [
      { Id: 1, Amount: 10.5, Rate: 0.2, Name: 'a' },
      { Id: 2, Amount: '4.5', Rate: 0.4, Name: 'b' },
    ];
    const stat = buildLocalStat(fields, rows, 'Id');
    expect(stat?.Amount).toBe(15);
    expect(stat?.Rate).toBeCloseTo(0.3);
  });

  it('没有数值列时返回 null', () => {
    expect(buildLocalStat([field({ name: 'Name', typeName: 'String' })], [{ Name: 'a' }])).toBeNull();
  });

  it('数值类型与百分比 ItemType 判定', () => {
    expect(isStatNumericField(field({ typeName: 'Int64' }))).toBe(true);
    expect(isStatNumericField(field({ typeName: 'String', itemType: 'money' }))).toBe(true);
    expect(isStatNumericField(field({ typeName: 'String', itemType: 'percentage' }))).toBe(true);
    expect(isStatNumericField(field({ typeName: 'String' }))).toBe(false);
  });
});
