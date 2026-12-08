import { describe, expect, it } from 'vitest';
import {
  filterUserRows,
  memberGuard,
  readRows,
  readTotal,
  shouldLoadNext,
  toMemberRow,
  type TenantMemberRow,
} from '@/api/tenantMembers';
import { tenantScopeParams } from '@/utils/tenantScope';

const row = (patch: Partial<TenantMemberRow>): TenantMemberRow => ({
  id: 1,
  tenantId: 5,
  userId: 10,
  userName: '小明',
  roleNames: '管理员',
  enable: true,
  joinedAt: '2026-01-01',
  ...patch,
});

describe('成员行归一（SPA-63r）', () => {
  it('兼容 camelCase 与 PascalCase 字段', () => {
    expect(toMemberRow({ Id: 7, TenantId: 3, UserId: 9, UserName: '张三', RoleNames: 'A,B', Enable: true, JoinTime: '2026-02-02' })).toEqual({
      id: 7,
      tenantId: 3,
      userId: 9,
      userName: '张三',
      roleNames: 'A,B',
      enable: true,
      joinedAt: '2026-02-02',
    });
    // 缺显示名时退回编号，缺时间字段时读创建时间
    const fallback = toMemberRow({ id: 1, userId: 4, enable: 'false', createTime: '2026-03-03' });
    expect(fallback.userName).toBe('#4');
    expect(fallback.enable).toBe(false);
    expect(fallback.joinedAt).toBe('2026-03-03');
  });

  it('分页读取兼容信封与直接数组，总数缺失返回 null', () => {
    expect(readRows({ data: [{ id: 1 }] })).toEqual([{ id: 1 }]);
    expect(readRows([{ id: 2 }])).toEqual([{ id: 2 }]);
    expect(readRows(null)).toEqual([]);

    expect(readTotal({ data: { items: [], totalCount: 42 } })).toBe(42);
    expect(readTotal({ total: 7 })).toBe(7);
    expect(readTotal({})).toBeNull();
  });

  it('逐页拉取的中止条件', () => {
    // 有总数：足够即停
    expect(shouldLoadNext(200, 200, 200, 450)).toBe(true);
    expect(shouldLoadNext(400, 50, 200, 450)).toBe(false);
    // 无总数：不足一页即停
    expect(shouldLoadNext(200, 0, 200, null)).toBe(false);
    expect(shouldLoadNext(100, 100, 200, null)).toBe(false);
    expect(shouldLoadNext(0, 200, 200, null)).toBe(true);
  });
});

describe('成员保护规则', () => {
  it('租户管理员不能被停用或移除，自己不能被移除', () => {
    expect(memberGuard(row({ userId: 2 }), 2, 9)).toBe('admin');
    expect(memberGuard(row({ userId: 9 }), 2, 9)).toBe('self');
    expect(memberGuard(row({ userId: 5 }), 2, 9)).toBeNull();
    // 未取得编号时不误判
    expect(memberGuard(row({ userId: 0 }), 0, 0)).toBeNull();
  });

  it('用户候选按关键字做大小写不敏感过滤', () => {
    const users = [
      { Name: 'Alice', Code: 'a01' },
      { name: 'bob', mobile: '13800000000' },
      { DisplayName: '张三' },
    ];
    expect(filterUserRows(users, 'ali')).toHaveLength(1);
    expect(filterUserRows(users, '1380')).toHaveLength(1);
    expect(filterUserRows(users, '张')).toHaveLength(1);
    // 空关键字返回全部
    expect(filterUserRows(users, '   ')).toHaveLength(3);
  });
});

describe('租户关系新增预填', () => {
  it('tenantId 查询参数归一为请求参数', () => {
    expect(tenantScopeParams({ tenantId: '12' })).toEqual({ tenantId: 12 });
    expect(tenantScopeParams({ tenantId: ['7'] })).toEqual({ tenantId: 7 });
    // 非法值不预填，也不阻断表单
    expect(tenantScopeParams({ tenantId: 'abc' })).toEqual({});
    expect(tenantScopeParams({ tenantId: '-1' })).toEqual({});
    expect(tenantScopeParams(null)).toEqual({});
  });
});
