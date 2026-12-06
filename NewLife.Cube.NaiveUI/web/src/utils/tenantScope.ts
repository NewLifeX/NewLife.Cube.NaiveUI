/**
 * 路由租户范围解析。
 *
 * 租户成员页由租户列表行「成员」入口进入，URL 携带 `?tenantId=5`。
 * 通用列表页必须把该入口范围随每次列表请求透传，否则后端会拒绝访问或返回未过滤的成员。
 * 这里只解析和透传租户编号，不承担权限判断；访问控制始终由服务端完成。
 */

/**
 * 从路由 query 读取租户编号。
 *
 * 只接受正整数；数组取首项，便于兼容重复 query。缺省或非法值返回 null，
 * 不在前端判定是否有权访问，交由服务端返回明确错误。
 *
 * @param value 路由 query 中的 tenantId 原值
 * @returns 正整数租户编号；缺省或非法时返回 null
 */
export function parseTenantId(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * 入口租户范围参数。
 *
 * @param query 路由 query
 * @returns 有效租户编号对应的请求参数；缺失或非法时返回空对象
 */
export function tenantScopeParams(query: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const id = parseTenantId(query?.tenantId);
  return id === null ? {} : { tenantId: id };
}

/**
 * 合并列表查询参数与入口租户范围。
 *
 * 入口 tenantId 最后合并，确保筛选、重置、分页、排序以及页面内查询动作都不会丢失租户范围。
 *
 * @param params 页面搜索条件
 * @param query 路由 query
 * @returns 带入口租户范围的新参数对象
 */
export function mergeTenantScope(
  params: Record<string, unknown>,
  query: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const scope = tenantScopeParams(query);
  return Object.keys(scope).length > 0 ? { ...params, ...scope } : { ...params };
}
/**
 * 是否为租户成员入口路径。
 *
 * 现有路由契约为 `/Admin/TenantUser`；ASP.NET 路由大小写不敏感，这里忽略大小写、反斜杠与结尾斜杠。
 *
 * @param path 当前路由路径
 * @returns 是否租户成员入口
 */
export function isTenantMemberPath(path?: string | null): boolean {
  const clean = (path ?? '')
    .split('?')[0]!
    .split('#')[0]!
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  return clean.toLowerCase() === '/admin/tenantuser';
}
