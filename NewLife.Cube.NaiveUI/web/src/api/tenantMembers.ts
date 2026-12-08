/**
 * 租户成员管理接口层（SPA-63r）。
 *
 * 页面与接口一一对应，便于单测：
 * - 成员列表走 `/api/Admin/TenantUser?tenantId=`（按页拉完，接口仍分页）；
 * - 添加成员走 `/api/Admin/TenantUser/AddMember`；
 * - 启用/停用走 `ToggleMember`，移除走 `RemoveMember`。
 * 访问控制由服务端完成，前端只在明显的保护规则（管理员/自己）上先隐藏按钮。
 */
import cubeApi from '@/api';

/** 成员行（对齐 `/Admin/TenantUser` 列表项） */
export interface TenantMemberRow {
  /** 成员关系编号 */
  id: number;
  /** 租户编号 */
  tenantId: number;
  /** 用户编号 */
  userId: number;
  /** 用户显示名 */
  userName: string;
  /** 角色名称串 */
  roleNames: string;
  /** 成员关系是否启用 */
  enable: boolean;
  /** 加入时间 */
  joinedAt: string;
}

/** 角色选项 */
export interface TenantRoleOption {
  id: number;
  name: string;
}

/** 成员保护原因：租户管理员 / 当前登录用户 / 无限制 */
export type MemberGuard = 'admin' | 'self' | null;

/** 大小写容错读取 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const lower = name.toLowerCase();
  const key = Object.keys(source).find((item) => item.toLowerCase() === lower);
  return key ? source[key] : undefined;
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 兼容 `{ data: [...] }` 信封与直接数组。
 *
 * @param body 响应体
 * @returns 行列表
 */
export function readRows(body: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(body)) return body as Array<Record<string, unknown>>;
  const data = (body as { data?: unknown } | null | undefined)?.data;
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

/**
 * 读取分页总数：兼容 data 为 `{ items, totalCount }` 与响应体多字段两种写法。
 *
 * @param body 响应体
 * @returns 总数；未下发时返回 null
 */
export function readTotal(body: unknown): number | null {
  const bodyData = (body as { data?: unknown } | null | undefined)?.data as Record<string, unknown> | undefined;
  const candidates = [bodyData?.totalCount, bodyData?.total, (body as Record<string, unknown> | null)?.totalCount, (body as Record<string, unknown> | null)?.total];
  for (const value of candidates) {
    const parsed = number(value);
    if (parsed > 0) return parsed;
  }
  return null;
}

/** 行 → 成员行 */
export function toMemberRow(row: Record<string, unknown>): TenantMemberRow {
  return {
    id: number(pick(row, 'id')),
    tenantId: number(pick(row, 'tenantId')),
    userId: number(pick(row, 'userId')),
    userName: text(pick(row, 'userName')) || `#${number(pick(row, 'userId'))}`,
    roleNames: text(pick(row, 'roleNames')),
    enable: pick(row, 'enable') === true || pick(row, 'enable') === 'true' || pick(row, 'enable') === 1,
    joinedAt: text(pick(row, 'joinTime')) || text(pick(row, 'createTime')),
  };
}

/**
 * 是否继续拉下一页。
 *
 * @param loaded 已加载数量
 * @param chunk 本次返回数量
 * @param pageSize 页大小
 * @param total 总数（未知传 null）
 * @returns 是否继续
 */
export function shouldLoadNext(loaded: number, chunk: number, pageSize: number, total: number | null): boolean {
  if (chunk <= 0 || loaded >= 50 * pageSize) return false;
  if (total !== null) return loaded < total && chunk >= pageSize;
  return chunk >= pageSize;
}

/**
 * 成员保护原因。
 *
 * 后端会拒绝移除租户管理员与自己；前端先隐藏按钮，避免点了才报错。
 *
 * @param row 成员行
 * @param managerId 租户管理员用户编号
 * @param selfId 当前登录用户编号
 * @returns 保护原因；无限制返回 null
 */
export function memberGuard(row: TenantMemberRow, managerId: number, selfId: number): MemberGuard {
  if (managerId > 0 && row.userId === managerId) return 'admin';
  if (selfId > 0 && row.userId === selfId) return 'self';
  return null;
}

/**
 * 按关键字过滤用户候选（本地过滤远程搜索结果，便于测试）。
 *
 * @param rows 用户行
 * @param keyword 关键字
 * @returns 过滤后的行
 */
export function filterUserRows(rows: Array<Record<string, unknown>>, keyword: string): Array<Record<string, unknown>> {
  const text2 = (keyword ?? '').trim().toLowerCase();
  if (!text2) return rows;
  return rows.filter((row) => {
    const fields = ['name', 'displayName', 'code', 'mobile'];
    return fields.some((field) => String(pick(row, field) ?? '').toLowerCase().includes(text2));
  });
}

/** 拉取当前租户全部成员（接口分页，逐页拉完） */
export async function fetchMembers(tenantId: number): Promise<TenantMemberRow[]> {
  const pageSize = 200;
  const rows: Array<Record<string, unknown>> = [];
  for (let pageIndex = 1; pageIndex <= 50; pageIndex++) {
    const res = await cubeApi.client.get('/api/Admin/TenantUser', { params: { tenantId, pageIndex, pageSize } });
    const chunk = readRows((res as { data?: unknown } | null)?.data ?? res);
    rows.push(...chunk);
    if (!shouldLoadNext(rows.length, chunk.length, pageSize, readTotal((res as { data?: unknown } | null)?.data ?? res))) break;
  }
  return rows.map(toMemberRow);
}

/**
 * 读取租户详情（名称、管理员、可用角色）。
 *
 * @param tenantId 租户编号
 * @returns 名称、管理员编号与角色列表
 */
export async function fetchTenant(tenantId: number): Promise<{
  name: string;
  managerId: number;
  roleIds: number[];
}> {
  const res = await cubeApi.client.get(`/api/Admin/Tenant/${tenantId}`);
  const row = (((res as { data?: unknown } | null)?.data ?? {}) as Record<string, unknown>) ?? {};
  const roleIdsRaw = text(pick(row, 'roleIds'));
  return {
    name: text(pick(row, 'name')),
    managerId: number(pick(row, 'managerId')),
    roleIds: roleIdsRaw
      .split(',')
      .map((item) => Number(item))
      .filter((item) => Number.isFinite(item) && item > 0),
  };
}

/**
 * 加载租户可用角色。租户配置了角色组时只保留组内角色，避免把平台角色授予租户成员。
 *
 * @param roleIds 租户角色组；为空表示不限
 * @returns 角色选项
 */
export async function fetchRoles(roleIds: number[] = []): Promise<TenantRoleOption[]> {
  const res = await cubeApi.client.get('/api/Admin/Role', { params: { pageSize: 200 } });
  const rows = readRows((res as { data?: unknown } | null)?.data ?? res);
  return rows
    .map((row) => ({ id: number(pick(row, 'id')), name: text(pick(row, 'name')) }))
    .filter((role) => role.id > 0 && (roleIds.length === 0 || roleIds.includes(role.id)));
}

/** 添加成员 */
export async function addMember(tenantId: number, userId: number, roleIds: number[]): Promise<void> {
  await cubeApi.client.post('/api/Admin/TenantUser/AddMember', null, {
    params: { tenantId, userId, roleIds: roleIds.join(',') },
  });
}

/** 启用/停用成员 */
export async function toggleMember(id: number, enable: boolean): Promise<void> {
  await cubeApi.client.post('/api/Admin/TenantUser/ToggleMember', null, { params: { id, enable } });
}

/** 移除成员 */
export async function removeMember(id: number): Promise<void> {
  await cubeApi.client.post('/api/Admin/TenantUser/RemoveMember', null, { params: { id } });
}
