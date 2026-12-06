import { describe, expect, it } from 'vitest';
import { isTenantMemberPath, mergeTenantScope, parseTenantId, tenantScopeParams } from '@/utils/tenantScope';

describe('路由租户范围', () => {
  it('只接受正整数租户编号，数组取首项', () => {
    expect(parseTenantId('5')).toBe(5);
    expect(parseTenantId(5)).toBe(5);
    expect(parseTenantId(['6', '7'])).toBe(6);
    expect(parseTenantId(' 8 ')).toBe(8);
  });

  it('缺失、非数字与非正整数返回 null', () => {
    expect(parseTenantId(undefined)).toBeNull();
    expect(parseTenantId(null)).toBeNull();
    expect(parseTenantId('')).toBeNull();
    expect(parseTenantId('abc')).toBeNull();
    expect(parseTenantId('0')).toBeNull();
    expect(parseTenantId('-1')).toBeNull();
    expect(parseTenantId('1.5')).toBeNull();
  });

  it('有效 tenantId 生成透传参数，缺失时返回空对象', () => {
    expect(tenantScopeParams({ tenantId: '5' })).toEqual({ tenantId: 5 });
    expect(tenantScopeParams({})).toEqual({});
    expect(tenantScopeParams(null)).toEqual({});
  });

  it('合并时保留搜索条件并强制保留入口租户', () => {
    expect(mergeTenantScope({ q: 'alice', pageIndex: 2 }, { tenantId: '5' })).toEqual({
      q: 'alice',
      pageIndex: 2,
      tenantId: 5,
    });
    // 页面内条件不能覆盖入口租户，避免切换/筛选后串到其它租户
    expect(mergeTenantScope({ tenantId: 9, q: 'x' }, { tenantId: '5' })).toEqual({ tenantId: 5, q: 'x' });
  });
});
describe('租户成员入口路径识别', () => {
  it('按现有路由契约忽略大小写、反斜杠与结尾斜杠', () => {
    expect(isTenantMemberPath('/Admin/TenantUser')).toBe(true);
    expect(isTenantMemberPath('/admin/tenantuser/')).toBe(true);
    expect(isTenantMemberPath('/ADMIN/TENANTUSER?tenantId=5')).toBe(true);
    expect(isTenantMemberPath('\\Admin\\TenantUser')).toBe(true);
  });

  it('普通实体路径不识别为成员页', () => {
    expect(isTenantMemberPath('/Admin/User')).toBe(false);
    expect(isTenantMemberPath('/Admin/Tenant')).toBe(false);
    expect(isTenantMemberPath('/Admin/TenantUserLog')).toBe(false);
    expect(isTenantMemberPath('')).toBe(false);
  });
});
