import { describe, expect, it } from 'vitest';
import {
  columnCellStyle,
  columnMaxWidthStyle,
  columnMaxWidthVar,
  columnTooltipText,
  resolveColumnWidthRange,
  shouldEllipsisColumn,
} from '@/utils/columnWidth';

describe('列宽最小最大自适应（SPA-21s）', () => {
  it('同时声明 min/max 时按区间自适应，不再走固定宽度', () => {
    const range = resolveColumnWidthRange({ name: 'Scope', minWidth: 120, columnMaxWidth: 260 }, 200);
    expect(range).toEqual({ minWidth: 120, maxWidth: 260, ranged: true });
    // 固定宽度被丢弃，否则会覆盖区间
    expect(range.width).toBeUndefined();
    expect(shouldEllipsisColumn(range)).toBe(true);
  });

  it('只声明一端时另一端按默认上下限补齐，写反的区间自动交换', () => {
    // 共享包口径：只给 min 时以默认上限封顶，只给 max 时以默认下限兜底
    expect(resolveColumnWidthRange({ name: 'A', minWidth: 90 })).toEqual({ minWidth: 90, maxWidth: 420, ranged: true });
    expect(resolveColumnWidthRange({ name: 'B', columnMaxWidth: 180 })).toEqual({ minWidth: 120, maxWidth: 180, ranged: true });
    expect(resolveColumnWidthRange({ name: 'C', minWidth: 300, columnMaxWidth: 200 })).toEqual({
      minWidth: 200,
      maxWidth: 300,
      ranged: true,
    });
  });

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

describe('列上限真实生效（SPA-21s，naive-ui maxWidth 只作用于 <col>）', () => {
  /** 实测 Log/meta 的四组声明区间 */
  const logRanges = {
    Remark: resolveColumnWidthRange({ name: 'Remark', minWidth: 320, columnMaxWidth: 640 }),
    Action: resolveColumnWidthRange({ name: 'Action', minWidth: 120, columnMaxWidth: 220 }),
    TraceId: resolveColumnWidthRange({ name: 'TraceId', minWidth: 80, columnMaxWidth: 160 }),
    CreateTime: resolveColumnWidthRange({ name: 'CreateTime', minWidth: 90, columnMaxWidth: 160 }),
  };

  it('四组区间解析为对应的最小/最大像素', () => {
    expect(logRanges.Remark).toMatchObject({ minWidth: 320, maxWidth: 640 });
    expect(logRanges.Action).toMatchObject({ minWidth: 120, maxWidth: 220 });
    expect(logRanges.TraceId).toMatchObject({ minWidth: 80, maxWidth: 160 });
    expect(logRanges.CreateTime).toMatchObject({ minWidth: 90, maxWidth: 160 });
  });

  it('容器样式把每列上限写成 CSS 变量，供单元格 max-width 读取', () => {
    const style = columnMaxWidthStyle(logRanges);
    expect(style['--cube-col-max-Remark']).toBe('640px');
    expect(style['--cube-col-max-Action']).toBe('220px');
    expect(style['--cube-col-max-TraceId']).toBe('160px');
    expect(style['--cube-col-max-CreateTime']).toBe('160px');
  });

  it('单元格样式读取本列变量，未声明的列不输出上限', () => {
    expect(columnCellStyle('Remark')).toEqual({ '--cube-max': 'var(--cube-col-max-Remark, 100%)' });
    const style = columnMaxWidthStyle({ Name: resolveColumnWidthRange({ name: 'Name' }, 140) });
    expect(style).toEqual({});
  });

  it('变量名对特殊字符做替换，避免生成非法 CSS 属性', () => {
    expect(columnMaxWidthVar('a.b/c')).toBe('--cube-col-max-a_b_c');
    expect(columnMaxWidthVar('')).toBe('--cube-col-max-col');
  });
});
