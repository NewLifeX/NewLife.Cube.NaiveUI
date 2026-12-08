import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  buildSearchParams,
  countActiveSearch,
  hasActiveSearch,
  isEmptySearchValue,
  isKeywordField,
  isRangeField,
  isUserField,
  searchControlOf,
  searchPlaceholder,
  splitSearchFields,
  summarizeSearch,
} from '@/utils/search';

const field = (patch: Partial<DataField>): DataField => ({ name: 'Value', typeName: 'String', ...patch });

describe('搜索字段识别', () => {
  it('kind=keyword 与 q 名称识别为关键字', () => {
    expect(isKeywordField(field({ name: 'q' }))).toBe(true);
    expect(isKeywordField(field({ name: 'Keyword' }))).toBe(true);
    expect(isKeywordField(field({ name: 'Name', kind: 'keyword' }))).toBe(true);
    expect(isKeywordField(field({ name: 'Name' }))).toBe(false);
  });

  it('range 需要结束参数名', () => {
    expect(isRangeField(field({ kind: 'range', end: 'dtEnd' }))).toBe(true);
    expect(isRangeField(field({ kind: 'range' }))).toBe(false);
    expect(isRangeField(field({}))).toBe(false);
  });

  it('itemType=user 识别为大基数关联字段', () => {
    expect(isUserField(field({ name: 'UserId', itemType: 'user' }))).toBe(true);
    expect(isUserField(field({ name: 'UserId', itemType: 'User' }))).toBe(true);
    expect(isUserField(field({ name: 'UserId' }))).toBe(false);
  });

  it('拆分关键字与普通条件，关键字不进入条件区', () => {
    const keyword = field({ name: 'q', kind: 'keyword' });
    const name = field({ name: 'Name' });
    const enable = field({ name: 'Enable', typeName: 'Boolean' });
    expect(splitSearchFields([name, keyword, enable])).toEqual({ keyword, conditions: [name, enable] });
    expect(splitSearchFields([name]).keyword).toBeUndefined();
    expect(splitSearchFields([keyword]).conditions).toEqual([]);
  });
});

describe('buildSearchParams', () => {
  const fields = [
    field({ name: 'q', displayName: '关键字', kind: 'keyword' }),
    field({ name: 'Enable', typeName: 'Boolean' }),
    field({ name: 'dtStart', typeName: 'DateTime', kind: 'range', end: 'dtEnd', field: 'UpdateTime' }),
  ];

  it('剔除空条件并保留布尔 false', () => {
    const params = buildSearchParams(fields, { q: '  ', Enable: false, dtStart: '', dtEnd: null });
    expect(params).toEqual({ Enable: false });
  });

  it('关键字去除首尾空白', () => {
    const params = buildSearchParams(fields, { q: ' 小明 ', Enable: undefined, dtStart: '', dtEnd: '' });
    expect(params).toEqual({ q: '小明' });
  });

  it('区间同时输出开始与结束', () => {
    const params = buildSearchParams(fields, { dtStart: '2026-01-01', dtEnd: '2026-12-31' });
    expect(params).toEqual({ dtStart: '2026-01-01', dtEnd: '2026-12-31' });
  });

  it('只填区间一端时仅提交该端', () => {
    expect(buildSearchParams(fields, { dtStart: '2026-01-01' })).toEqual({ dtStart: '2026-01-01' });
  });

  it('用户选择按数字编号提交', () => {
    const user = field({ name: 'UserId', itemType: 'user' });
    expect(buildSearchParams([user], { UserId: 123 })).toEqual({ UserId: 123 });
  });
});

describe('搜索控件与条件摘要', () => {
  it('多选值归一为逗号串', () => {
    const params = buildSearchParams([field({ name: 'RoleIds', multiple: true })], { RoleIds: [1, 2, 3] });
    expect(params).toEqual({ RoleIds: '1,2,3' });
  });

  it('按 dataSource / lovCode / area / 布尔判定控件', () => {
    expect(searchControlOf(field({ name: 'Kind', dataSource: { '1': '甲' } }))).toBe('select');
    expect(searchControlOf(field({ name: 'Tags', dataSource: { a: 'A' }, multiple: true }))).toBe('multi');
    expect(searchControlOf(field({ name: 'Customer', lovCode: 'List.Customer' }))).toBe('lov');
    expect(searchControlOf(field({ name: 'AreaId', itemType: 'area3' }))).toBe('area');
    expect(searchControlOf(field({ name: 'UserId', itemType: 'user', dataSource: { '1': '甲' } }))).toBe('user');
    expect(searchControlOf(field({ name: 'Enable', typeName: 'Boolean' }))).toBe('boolean');
    // 无数据源、无映射的纯数值列按约定不渲染搜索项（SPA-20r）
    expect(searchControlOf(field({ name: 'Age', typeName: 'Int32' }))).toBe('none');
    expect(searchControlOf(field({ name: 'dtStart', kind: 'range', end: 'dtEnd' }))).toBe('range');
  });

  it('有业务条件才算激活（排除排序）', () => {
    expect(hasActiveSearch({ sort: 'Id', desc: true })).toBe(false);
    expect(hasActiveSearch({ Enable: false })).toBe(true);
    expect(countActiveSearch([field({ name: 'q', kind: 'keyword' })], { q: 'abc' })).toBe(1);
  });

  it('条件摘要逐行输出', () => {
    expect(summarizeSearch({ sort: 'Id', Enable: true, q: 'x' })).toEqual(['Enable = true', 'q = x']);
  });
});

describe('空值与占位符', () => {
  it('isEmptySearchValue 覆盖空串、空数组与 null', () => {
    expect(isEmptySearchValue(null)).toBe(true);
    expect(isEmptySearchValue(undefined)).toBe(true);
    expect(isEmptySearchValue('  ')).toBe(true);
    expect(isEmptySearchValue([])).toBe(true);
    expect(isEmptySearchValue(0)).toBe(false);
    expect(isEmptySearchValue(false)).toBe(false);
  });

  it('searchPlaceholder 区分关键字与字段类型', () => {
    expect(searchPlaceholder(field({ name: 'q', kind: 'keyword' }))).toBe('请输入关键字');
    expect(searchPlaceholder(field({ name: 'UserId', itemType: 'user' }))).toBe('输入用户名、昵称或手机号搜索');
    expect(searchPlaceholder(field({ name: 'Enable', typeName: 'Boolean', displayName: '启用' }))).toBe('请选择启用');
    expect(searchPlaceholder(field({ name: 'Kind', displayName: '种类', dataSource: { '1': '甲' } }))).toBe('请选择种类');
    expect(searchPlaceholder(field({ name: 'Name', displayName: '名称' }))).toBe('请输入名称');
  });
});
