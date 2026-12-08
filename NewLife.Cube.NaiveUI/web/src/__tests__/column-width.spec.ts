import { describe, expect, it } from 'vitest';
import { resolveColumnWidthRange, shouldEllipsisColumn, columnTooltipText } from '@/utils/columnWidth';

describe('列宽最小最大自适应（SPA-21s）', () => {
  it('同时声明 min/max 时按区间自适应，不再走固定宽度', () => {
    const range = resolveColumnWidthRange({ name: 'Scope', minWidth: 120, columnMaxWidth: 260 }, 200);
    expect(range).toEqual({ minWidth: 120, maxWidth: 260, ranged: true });
    // 固定宽度被丢弃，否则会覆盖区间
    expect(range.width).toBeUndefined();
    expect(shouldEllipsisColumn(range)).toBe(true);
  });

  it('只声明一端时另一端兜底，min > max 按 max 收敛', () => {
    expect(resolveColumnWidthRange({ name: 'A', minWidth: 90 })).toEqual({ minWidth: 90, maxWidth: 90, ranged: true });
    expect(resolveColumnWidthRange({ name: 'B', columnMaxWidth: 180 })).toEqual({ minWidth: 180, maxWidth: 180, ranged: true });
    expect(resolveColumnWidthRange({ name: 'C', minWidth: 300, columnMaxWidth: 200 })).toEqual({
      minWidth: 200,
      maxWidth: 300,
      ranged: true,
    });  });

  it('未声明的列沿用共享包固定宽度且不省略', () => {
    const range = resolveColumnWidthRange({ name: 'Id' }, 80);
    expect(range).toEqual({ width: 80, ranged: false });
    expect(shouldEllipsisColumn(range)).toBe(false);
    // 非法值（0/负数/NaN）视为未声明
    expect(resolveColumnWidthRange({ name: 'X', minWidth: 0, columnMaxWidth: -5 }).ranged).toBe(false);
  });

  it('超过上限的列给出悬浮全文', () => {
    const range = resolveColumnWidthRange({ name: 'Scope', minWidth: 120, columnMaxWidth: 260 });
    expect(columnTooltipText('openid profile email', range)).toBe('openid profile email');
    expect(columnTooltipText(null, range)).toBe('');
    expect(columnTooltipText('text', resolveColumnWidthRange({ name: 'Id' }, 80))).toBe('');
  });
});
