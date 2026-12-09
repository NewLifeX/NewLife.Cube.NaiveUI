import { describe, expect, it } from 'vitest';
import type { SearchField } from '@/utils/mapSearch';
import {
  buildMapRemoteRequest,
  entitySearchUrls,
  isPlainNumericSearch,
  readMapField,
  readMapProvider,
  resolveMapLookup,
  resolveMapSearchPlan,
  toMapOption,
  toMapSubmitValue,
} from '@/utils/mapSearch';
import { searchControlOf, searchPlaceholder, visibleConditionFields } from '@/utils/search';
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
  it('有 mapProvider + dataSource 走本地下拉，用户检索交给 user 分类', () => {
    // 关联表小、后端已下发完整选项：本地下拉并提交关联键
    const local = field({ name: 'TenantId', typeName: 'Int32', mapField: 'TenantId', mapProvider: { entity: 'Tenant' }, dataSource: { '1': '管理员' } });
    expect(resolveMapSearchPlan(local)).toEqual({ kind: 'select' });

    // 用户检索不走关联表方案（由搜索控件按 user 分类处理）
    const user = field({ name: 'UserId', typeName: 'Int32', itemType: 'user', dataSource: { '1': '甲' } });
    expect(resolveMapSearchPlan(user)).toEqual({ kind: 'none' });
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
  it('用户实体请求 UserSearch，实体按 /api/Admin/{entity} 优先并保留兜底地址', () => {
    const userPlan = resolveMapSearchPlan(field({ name: 'UserId', mapProvider: { entity: 'User' } }));
    expect(buildMapRemoteRequest(userPlan, ' 小明 ')).toMatchObject({ url: '/Cube/UserSearch', params: { key: '小明' } });

    // 实测：/api/Tenant 直接 404，/api/Admin/Tenant 才返回列表；/api/{entity}/Index 会 500
    const tenantPlan = resolveMapSearchPlan(field({ name: 'TenantId', mapProvider: { entity: 'Tenant' } }));
    expect(buildMapRemoteRequest(tenantPlan, 'abc')).toMatchObject({
      url: '/api/Admin/Tenant',
      urls: ['/api/Admin/Tenant', '/api/Tenant'],
      params: { key: 'abc', pageSize: 20 },
    });
  });

  it('关键字为空时首屏请求不带关键字', () => {
    const plan = resolveMapSearchPlan(field({ name: 'TenantId', mapProvider: { entity: 'Tenant' } }));
    expect(buildMapRemoteRequest(plan, '   ')).toMatchObject({ url: '/api/Admin/Tenant', params: { key: undefined, pageSize: 20 } });

    const local = resolveMapSearchPlan(field({ name: 'RoleId', dataSource: { '1': '甲' } }));
    expect(buildMapRemoteRequest(local, 'x')).toBeNull();
  });

  it('实体地址候选：已带 Area 前缀时不再重复拼接', () => {
    expect(entitySearchUrls('Tenant')).toEqual(['/api/Admin/Tenant', '/api/Tenant']);
    expect(entitySearchUrls('Admin/Tenant')).toEqual(['/api/Admin/Tenant']);
    expect(entitySearchUrls('')).toEqual([]);
  });

  it('关联表行映射为选项时提交关联键，缺键返回 null', () => {
    const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
    expect(toMapOption({ Id: 7, Name: '租户甲' }, provider)).toEqual({ value: 7, label: '租户甲' });
    expect(toMapOption({ id: 8, name: '租户乙' }, provider)).toEqual({ value: 8, label: '租户乙' });
    expect(toMapOption({ Name: '无编号' }, provider)).toBeNull();
  });

  it('整型关联键按数字提交，空值不提交', () => {
    const intField = field({ name: 'TenantId', typeName: 'Int32', mapProvider: { entity: 'Tenant' } });
    const strField = field({ name: 'Code', typeName: 'String', mapProvider: { entity: 'Tenant', key: 'Code' } });
    expect(toMapSubmitValue(intField, '12')).toBe(12);
    // 字符串键保持字符串，不能因为「看起来像数字」就改写类型
    expect(toMapSubmitValue(strField, '12')).toBe('12');
    expect(toMapSubmitValue(strField, 'abc')).toBe('abc');
    expect(toMapSubmitValue(intField, '')).toBeUndefined();
    expect(toMapSubmitValue(intField, null)).toBeUndefined();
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

describe('真实 UserOnline/meta 搜索形状（SPA-20r）', () => {
  /** 实测 /api/Admin/UserOnline/meta 的 data.search */
  const searchFields: SearchField[] = [
    { name: 'q', displayName: '关键字', typeName: 'String', virtual: true, kind: 'keyword' },
    { name: 'UserId', displayName: '用户', description: '当前登录人', typeName: 'Int32', itemType: 'user' },
    { name: 'SessionId', displayName: '会话', typeName: 'String', length: 50, nullable: true },
    { name: 'AppId', displayName: '客户端应用', typeName: 'String', length: 50, nullable: true },
    {
      name: 'TenantId',
      displayName: '租户',
      typeName: 'Int32',
      mapField: 'TenantId',
      mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' },
      dataSource: { '1': '默认租户' },
    },
    { kind: 'range', name: 'dtStart', end: 'dtEnd', field: 'CreateTime', displayName: '创建时间', typeName: 'DateTime' },
  ];

  it('TenantId 有数据源走本地下拉，UserId 走专用用户检索（不是数字区间）', () => {
    const tenant = searchFields.find((item) => item.name === 'TenantId')!;
    const user = searchFields.find((item) => item.name === 'UserId')!;
    expect(searchControlOf(tenant)).toBe('select');
    expect(resolveMapSearchPlan(tenant)).toEqual({ kind: 'select' });
    // UserId 是 itemType=user：远程用户检索，绝不能退化成最小值/最大值数字区间
    expect(searchControlOf(user)).toBe('user');
    expect(isPlainNumericSearch(user)).toBe(false);
    expect(resolveMapSearchPlan(user)).toEqual({ kind: 'none' });
  });

  it('渲染条件剔除隐藏项并保持字段顺序', () => {
    const visible = visibleConditionFields(searchFields).map((field) => field.name);
    expect(visible).toEqual(['UserId', 'SessionId', 'AppId', 'TenantId', 'dtStart']);
    // 关键字单独交给关键字框，不进入条件栅格
    expect(visible).not.toContain('q');
  });

  it('候选地址不可用时隐藏该条件，不再渲染空输入框', () => {
    const visible = visibleConditionFields(searchFields, new Set(['userid'])).map((field) => field.name);
    expect(visible).toEqual(['SessionId', 'AppId', 'TenantId', 'dtStart']);
  });

  it('mapField 空 + 无 mapProvider + 无 dataSource 的裸数值列隐藏', () => {
    // UserOnline 的 SessionId 之外，真实契约里还有「映射键为空」的数值列
    const bareInt = { name: 'Score', typeName: 'Int32' } as SearchField;
    expect(isPlainNumericSearch(bareInt)).toBe(true);
    expect(searchControlOf(bareInt)).toBe('none');
    const mappedNoSource = { name: 'OwnerId', typeName: 'Int32', mapField: 'OwnerId' } as SearchField;
    expect(resolveMapSearchPlan(mappedNoSource)).toEqual({ kind: 'hidden' });
    expect(searchControlOf(mappedNoSource)).toBe('none');
  });
});

describe('候选地址回退（resolveMapLookup）', () => {
  const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
  const request = { urls: ['/api/Admin/Tenant', '/api/Tenant'], params: { q: 'x', pageSize: 20 } };

  it('第一个地址 404 时换下一个，命中后返回选项', async () => {
    const tried: string[] = [];
    const result = await resolveMapLookup(request, provider, async (url) => {
      tried.push(url);
      if (url === '/api/Admin/Tenant') throw Object.assign(new Error('404'), { response: { status: 404 } });
      return { code: 0, data: [{ id: 1, name: '默认租户' }] };
    });
    expect(tried).toEqual(['/api/Admin/Tenant', '/api/Tenant']);
    expect(result).toMatchObject({ unavailable: false, options: [{ value: 1, label: '默认租户' }] });
  });

  it('全部候选不可用时标记 unavailable，供调用方隐藏条件', async () => {
    const result = await resolveMapLookup(request, provider, async () => {
      throw Object.assign(new Error('500'), { response: { status: 500 } });
    });
    expect(result).toMatchObject({ unavailable: true, options: [] });
  });

  it('权限错误不重试候选地址，直接上抛', async () => {
    await expect(
      resolveMapLookup(request, provider, async () => {
        throw Object.assign(new Error('403'), { response: { status: 403 } });
      }),
    ).rejects.toThrow('403');
  });
});
