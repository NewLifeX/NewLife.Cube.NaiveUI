import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { resolveCellClass, resolveRowClass, virtualHeader } from '@/utils/rowStyle';

const fields: DataField[] = [
  { name: 'Enable', typeName: 'Boolean' },
  { name: 'Vip', typeName: 'Boolean' },
  { name: 'Locked', typeName: 'Boolean' },
  { name: 'MemberLevel', typeName: 'String' },
  { name: 'RowClass', typeName: 'String', virtual: true },
];

describe('行底色', () => {
  it('显式 RowClass 优先', () => {
    expect(resolveRowClass({ rowClass: 'vip' }, fields)).toBe('row-vip');
    expect(resolveRowClass({ RowClass: 'risk' }, fields)).toBe('row-risk');
  });

  it('按业务字段推断', () => {
    expect(resolveRowClass({ enable: false }, fields)).toBe('row-disabled');
    expect(resolveRowClass({ vip: true }, fields)).toBe('row-vip');
    expect(resolveRowClass({ locked: true }, fields)).toBe('row-risk');
    expect(resolveRowClass({ memberLevel: '钻石会员' }, fields)).toBe('row-vip');
    expect(resolveRowClass({}, fields)).toBe('');
  });
});

describe('单元格颜色与虚拟列', () => {
  it('字段 class 语义名映射', () => {
    expect(resolveCellClass({ name: 'State', class: 'success warning' }, {})).toBe('cell-success cell-warning');
  });

  it('布尔状态默认着色', () => {
    expect(resolveCellClass({ name: 'Enable' }, { enable: true })).toBe('cell-success');
    expect(resolveCellClass({ name: 'Locked' }, { locked: true })).toBe('cell-danger');
    expect(resolveCellClass({ name: 'Name' }, { name: 'x' })).toBe('');
  });

  it('虚拟列头加后缀', () => {
    expect(virtualHeader({ name: 'V', virtual: true } as DataField, '会员等级')).toBe('会员等级（虚拟）');
    expect(virtualHeader({ name: 'V' } as DataField, '名称')).toBe('名称');
  });
});
