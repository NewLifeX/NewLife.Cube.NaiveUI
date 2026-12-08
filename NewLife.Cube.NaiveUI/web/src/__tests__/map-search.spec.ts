import { describe, expect, it } from 'vitest';
import type { SearchField } from '@/utils/mapSearch';
import {
  buildMapRemoteRequest,
  isPlainNumericSearch,
  readMapField,
  readMapProvider,
  resolveMapSearchPlan,
  toMapOption,
  toMapSubmitValue,
} from '@/utils/mapSearch';
import { searchControlOf, searchPlaceholder } from '@/utils/search';
import { normalizeFieldValue } from '@/utils/form';

const field = (patch: Partial<SearchField>): SearchField => ({ name: 'Value', typeName: 'String', ...patch });

describe('关联字段的取值归一（SPA-20r）', () => {
  it('读取 mapProvider 时兼容 PascalCase 与缺省字段', () => {
    const camel = readMapProvider(field({ name: 'TenantId', mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name' } }));
    expect(camel).toEqual({ entity: 'Tenant', key: 'Id', display: 'Name', table: undefined });

    // 后端可能按 PascalCase 序列化关联表信息
    const pascal = readMapProvider(field({ name: 'UserId', mapProvider: { Entity: 'User' } } as Partial<SearchField>));
    expect(pascal?.entity).toBe('User');
    expect(pascal?.key).toBe('Id');
    expect(pascal?.display).toBe('Name');

    expect(readMapProvider(field({ name: 'Name' }))).toBeUndefined();
  });

  it('mapField 缺省时按空串处理，有映射时返回关联键字段名', () => {
    expect(readMapField(field({ name: 'UserName' }))).toBe('');
    expect(readMapField(field({ name: 'UserName', mapField: 'UserId' }))).toBe('UserId');
  });
});

describe('关联字段的搜索方案', () => {
  it('有 dataSource 走本地下拉，用户实体始终走远程检索', () => {
    const local = field({ name: 'RoleId', typeName: 'Int32', dataSource: { '1': '管理员' } });
    expect(resolveMapSearchPlan(local)).toEqual({ kind: 'select' });

    const user = field({ name: 'UserId', typeName: 'Int32', itemType: 'user', dataSource: { '1': '甲' } });
    expect(resolveMapSearchPlan(user).kind).toBe('remote');
    expect(resolveMapSearchPlan(user)).toMatchObject({ remote: 'user' });
  });

  it('仅有 mapProvider 时按实体远程检索，用户实体映射到用户接口', () => {
    const tenant = field({ name: 'TenantId', typeName: 'Int32', mapProvider: { entity: 'Tenant' } });
    expect(resolveMapSearchPlan(tenant)).toMatchObject({ kind: 'remote', remote: 'entity' });

    const user = field({ name: 'UserId', typeName: 'Int32', mapProvider: { entity: 'User' } });
    expect(resolveMapSearchPlan(user)).toMatchObject({ kind: 'remote', remote: 'user' });
  });

  it('无数据源、无映射的纯数值列不渲染', () => {
    const age = field({ name: 'Age', typeName: 'Int32' });
    expect(isPlainNumericSearch(age)).toBe(true);
    expect(resolveMapSearchPlan(age)).toEqual({ kind: 'hidden' });

    // 有数据源 / 有映射 / 非数值都不算纯数值列
    expect(isPlainNumericSearch(field({ name: 'RoleId', typeName: 'Int32', dataSource: { '1': '甲' } }))).toBe(false);
    expect(isPlainNumericSearch(field({ name: 'UserId', typeName: 'String' }))).toBe(false);
  });

  it('显式声明数值控件的 ItemType（money/percent/number）不算纯数值列', () => {
    // 这类列需要区间输入，不能被当作「无意义数值列」隐藏
    expect(isPlainNumericSearch(field({ name: 'Amount', typeName: 'Decimal', itemType: 'money' }))).toBe(false);
    expect(isPlainNumericSearch(field({ name: 'Score', typeName: 'Int32', itemType: 'number' }))).toBe(false);
    expect(searchControlOf(field({ name: 'Amount', typeName: 'Decimal', itemType: 'money' }))).toBe('number');
    expect(searchControlOf(field({ name: 'Score', typeName: 'Int32', itemType: 'number' }))).toBe('number');
  });
});

describe('远程检索请求与提交值', () => {
  it('用户实体请求 UserSearch，其它实体请求 /api/{entity} 取前 20 条', () => {
    const userPlan = resolveMapSearchPlan(field({ name: 'UserId', itemType: 'user' }));
    expect(buildMapRemoteRequest(userPlan, ' 小明 ')).toEqual({ url: '/Cube/UserSearch', params: { key: '小明' } });

    const tenantPlan = resolveMapSearchPlan(field({ name: 'TenantId', mapProvider: { entity: 'Tenant' } }));
    expect(buildMapRemoteRequest(tenantPlan, 'abc')).toEqual({
      url: '/api/Tenant',
      params: { q: 'abc', pageSize: 20 },
    });
  });

  it('关键字为空时首屏请求不带关键字', () => {
    const plan = resolveMapSearchPlan(field({ name: 'TenantId', mapProvider: { entity: 'Tenant' } }));
    expect(buildMapRemoteRequest(plan, '   ')).toEqual({ url: '/api/Tenant', params: { q: undefined, pageSize: 20 } });

    const local = resolveMapSearchPlan(field({ name: 'RoleId', dataSource: { '1': '甲' } }));
    expect(buildMapRemoteRequest(local, 'x')).toBeNull();
  });

  it('关联表行映射为选项时提交关联键，缺键返回 null', () => {
    const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
    expect(toMapOption({ Id: 7, Name: '租户甲' }, provider)).toEqual({ value: 7, label: '租户甲' });
    expect(toMapOption({ id: 8, name: '租户乙' }, provider)).toEqual({ value: 8, label: '租户乙' });
    expect(toMapOption({ Name: '无编号' }, provider)).toBeNull();
  });

  it('整型关联键按数字提交，空值不提交', () => {
    expect(toMapSubmitValue('12')).toBe(12);
    expect(toMapSubmitValue('abc')).toBe('abc');
    expect(toMapSubmitValue('')).toBeUndefined();
    expect(toMapSubmitValue(null)).toBeUndefined();
  });
});

describe('搜索控件判定与占位符', () => {
  it('关联字段判定为 map，纯数值列判定为 none', () => {
    expect(searchControlOf(field({ name: 'TenantId', typeName: 'Int32', mapProvider: { entity: 'Tenant' } }))).toBe('map');
    expect(searchControlOf(field({ name: 'Age', typeName: 'Int32' }))).toBe('none');
    expect(searchControlOf(field({ name: 'RoleId', typeName: 'Int32', dataSource: { '1': '甲' } }))).toBe('select');
  });

  it('关联字段占位符提示关键字搜索，数字列有映射时同样提示', () => {
    const tenant = field({ name: 'TenantId', displayName: '租户', mapProvider: { entity: 'Tenant' } });
    expect(searchPlaceholder(tenant)).toBe('输入关键字搜索租户');
  });

  it('关联键提交前不做数字区间拆分，整型键归一为数字', () => {
    const tenant = field({ name: 'TenantId', typeName: 'Int32', mapProvider: { entity: 'Tenant' } });
    expect(normalizeFieldValue(tenant, '5')).toBe(5);
    expect(normalizeFieldValue(tenant, '')).toBe('');
  });
});
