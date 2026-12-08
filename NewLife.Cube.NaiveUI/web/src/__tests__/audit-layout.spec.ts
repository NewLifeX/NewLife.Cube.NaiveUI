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

describe('真实 Log/meta 列表形状（SPA-66r）', () => {
  /** 实测 /api/Admin/Log/meta 的 data.list（字段名是 Success，displayName 是 Result） */
  const logList = [
    { header: '类别', name: 'Category', displayName: '类别', typeName: 'String' },
    { header: '操作', name: 'Action', displayName: '操作', typeName: 'String', minWidth: 120, columnMaxWidth: 220 },
    { header: '详细信息', name: 'Remark', displayName: '详细信息', typeName: 'String', minWidth: 320, columnMaxWidth: 640 },
    { header: '链接', name: 'LinkId', displayName: '链接', typeName: 'Int64' },
    { header: '成功', name: 'Success', displayName: 'Result', typeName: 'Boolean' },
    { header: '用户名', name: 'UserName', displayName: '用户名', typeName: 'String' },
    { header: '性能追踪', name: 'TraceId', displayName: '追踪', typeName: 'String', minWidth: 80, columnMaxWidth: 160 },
    { header: '时间', name: 'CreateTime', displayName: '时间', typeName: 'DateTime', minWidth: 90, columnMaxWidth: 160 },
  ];

  it('按字段名识别结论列（Success），而不是显示名 Result', () => {
    const success = logList.find((item) => item.name === 'Success')!;
    expect(columnPurpose(success.name, success.typeName)).toMatchObject({ purpose: 'result', isResult: true });
    // 若按 displayName 判定就会漏掉真实字段名
    expect(columnPurpose(success.name, success.typeName, false).isResult).toBe(true);
  });

  it('四组声明区间都按后端值保留，Remark 为详情列且最宽', () => {
    const widths = Object.fromEntries(
      logList.map((item) => [item.name, auditColumnWidth(item.name, item.typeName, item.minWidth !== undefined || item.columnMaxWidth !== undefined)]),
    );
    // 已声明区间的列不覆盖，交给 minWidth/columnMaxWidth 原值
    expect(widths.Remark).toBeUndefined();
    expect(widths.Action).toBeUndefined();
    expect(widths.TraceId).toBeUndefined();
    expect(widths.CreateTime).toBeUndefined();
    // 未声明区间的结论列补默认窄宽
    expect(widths.Success).toEqual({ minWidth: 90, columnMaxWidth: 120 });
    expect(columnPurpose('Remark', 'String').isDetail).toBe(true);
  });
});
