import { describe, expect, it } from 'vitest';
import { auditColumnWidth, auditResultOf, columnPurpose } from '@/utils/auditLayout';

describe('列用途判定（SPA-66r）', () => {
  it('结论列、详情列、时间列与操作列按字段语义识别', () => {
    expect(columnPurpose('Success', 'Boolean')).toMatchObject({ purpose: 'result', isResult: true });
    expect(columnPurpose('Result', 'String')).toMatchObject({ purpose: 'result', isResult: true });
    expect(columnPurpose('Remark', 'String')).toMatchObject({ purpose: 'detail', isDetail: true });
    expect(columnPurpose('Message', 'String')).toMatchObject({ purpose: 'detail', isDetail: true });
    expect(columnPurpose('CreateTime', 'DateTime')).toMatchObject({ purpose: 'time' });
    expect(columnPurpose('AnyDate', 'DateTime')).toMatchObject({ purpose: 'time' });
    expect(columnPurpose('Action', 'String')).toMatchObject({ purpose: 'action' });
    expect(columnPurpose('Name', 'String')).toMatchObject({ purpose: 'default' });
  });

  it('业务状态列与字典结论列不按审计结论处理', () => {
    // Status 是业务状态（1=待付款…），不能渲染成「成功」
    expect(columnPurpose('Status', 'Int32')).toMatchObject({ purpose: 'default', isResult: false });
    // 带数据字典的 Success/Result 同样走字典展示
    expect(columnPurpose('Success', 'Int32', true)).toMatchObject({ purpose: 'default', isResult: false });
  });
});

describe('审计页列宽建议', () => {
  it('结论列窄而醒目、详情列最宽、时间列适中', () => {
    expect(auditColumnWidth('Success', 'Boolean', false)).toEqual({ minWidth: 90, columnMaxWidth: 120 });
    expect(auditColumnWidth('Remark', 'String', false)).toEqual({ minWidth: 320, columnMaxWidth: 640 });
    expect(auditColumnWidth('CreateTime', 'DateTime', false)).toEqual({ minWidth: 90, columnMaxWidth: 160 });
    expect(auditColumnWidth('Action', 'String', false)).toEqual({ minWidth: 100, columnMaxWidth: 180 });
  });

  it('后端已声明区间时不覆盖，普通列不补默认值', () => {
    expect(auditColumnWidth('Remark', 'String', true)).toBeUndefined();
    expect(auditColumnWidth('Name', 'String', false)).toBeUndefined();
  });
});

describe('结论值归一', () => {
  it('布尔、数字、字符串三种写法都能识别', () => {
    expect(auditResultOf(true)).toBe('success');
    expect(auditResultOf('1')).toBe('success');
    expect(auditResultOf(false)).toBe('failed');
    expect(auditResultOf(0)).toBe('failed');
    expect(auditResultOf('False')).toBe('failed');
    expect(auditResultOf(null)).toBe('unknown');
    expect(auditResultOf('随便')).toBe('unknown');
  });
});
