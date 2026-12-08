/**
 * 权限整菜单快捷操作与受限模式（SPA-49r）。
 *
 * 角色权限树来自 `/Admin/Role/PermissionTree`：每个菜单有若干权限位，当前角色已授权位用 `granted` 位掩码表示。
 * 「全部权限 / 只读权限 / 清空权限」需要一次性作用到整棵树；
 * `restricted`（租户管理员）为真时，只能改动自己拥有的权限位，其余位保持原样。
 *
 * 这里放纯逻辑，权限树组件只负责渲染。
 */

/** 权限位定义：值（位掩码）与名称 */
export interface PermissionFlag {
  /** 位值，如 0x01 */
  value: number;
  /** 位名称，如「查看」 */
  name: string;
}

/** 权限菜单节点 */
export interface PermissionNode {
  /** 菜单编号 */
  id: number;
  /** 菜单名 */
  name: string;
  /** 显示名 */
  displayName?: string;
  /** 该菜单可用的权限位 */
  flags: PermissionFlag[];
  /** 已授权位掩码 */
  granted: number;
  /** 子菜单 */
  children?: PermissionNode[];
}

/** 批量操作类型：全部 / 只读 / 清空 */
export type PermissionBulkKind = 'all' | 'read' | 'none';

/** 内建「查看」位值（MVC `PermissionFlags.Detail` 为 1） */
export const READ_FLAG_VALUE = 0x01;

const READ_NAME_PATTERN = /(查看|浏览|读|read|view|detail|look)/;
const WRITE_NAME_PATTERN =
  /(编辑|修改|新增|添加|删除|导出|导入|重置|清空|update|edit|add|insert|delete|remove|export|import|reset|clear|write)/;

/**
 * 判断某位是否属于「只读」权限位。
 *
 * 不同控制器的位定义并不统一（Update 有时是 0x02、有时是 0x04），
 * 因此按位名优先判定；位名不可识别时回退内建查看位。
 *
 * @param flag 权限位
 * @returns 是否只读位
 */
export function isReadOnlyFlag(flag: PermissionFlag): boolean {
  const name = (flag.name ?? '').toLowerCase();
  if (!name) return flag.value === READ_FLAG_VALUE;
  if (READ_NAME_PATTERN.test(name)) return true;
  if (WRITE_NAME_PATTERN.test(name)) return false;
  return flag.value === READ_FLAG_VALUE;
}

/**
 * 收集整棵树的节点（深度优先，保留父子顺序）。
 *
 * @param nodes 权限树
 * @returns 扁平节点列表
 */
export function flattenPermissionTree(nodes: PermissionNode[] | null | undefined): PermissionNode[] {
  const result: PermissionNode[] = [];
  const walk = (list: PermissionNode[] | null | undefined) => {
    for (const node of list ?? []) {
      result.push(node);
      walk(node.children);
    }
  };
  walk(nodes);
  return result;
}

/**
 * 节点在「全部 / 只读 / 清空」下的目标位掩码（不考虑受限）。
 *
 * @param node 菜单节点
 * @param kind 批量操作类型
 * @returns 目标位掩码
 */
export function targetMask(node: PermissionNode, kind: PermissionBulkKind): number {
  if (kind === 'none') return 0;
  let mask = 0;
  for (const flag of node.flags ?? []) {
    if (kind === 'read' && !isReadOnlyFlag(flag)) continue;
    mask |= flag.value;
  }
  return mask;
}

/**
 * 单节点在受限模式下的新位掩码。
 *
 * 后端不下发 `owned`；受限时 `flags` **已经**是当前用户拥有的位，
 * 而 `granted` 是**目标角色**当前的位。因此可授予范围只能是 `flags`，
 * 不能用 `granted & flags` 求交集——目标角色该菜单一个位都没有时（`granted=0`），
 * 那样会让租户管理员永远无法给角色新增权限。
 *
 * - 「全部 / 只读」：在自己拥有的位（flags）内设置，`flags` 之外的位（系统管理员授予）原样保留；
 * - 「清空」：只清自己拥有的位，`flags` 之外的位保持不变。
 *
 * @param node 菜单节点
 * @param kind 批量操作类型
 * @param restricted 是否受限
 * @returns 新位掩码
 */
export function bulkNodeMask(node: PermissionNode, kind: PermissionBulkKind, restricted: boolean): number {
  if (!restricted) return targetMask(node, kind);
  const owned = (node.flags ?? []).reduce((mask, flag) => mask | flag.value, 0);
  const outside = node.granted & ~owned;
  return kind === 'none' ? outside : (targetMask(node, kind) & owned) | outside;
}

/**
 * 一次性应用批量操作，返回新的权限树（不修改入参，便于单测与撤销）。
 *
 * @param nodes 原权限树
 * @param kind 批量操作类型
 * @param restricted 是否受限（租户管理员）
 * @returns 新的权限树
 */
export function applyPermissionBulk(
  nodes: PermissionNode[],
  kind: PermissionBulkKind,
  restricted = false,
): PermissionNode[] {
  const walk = (list: PermissionNode[]): PermissionNode[] =>
    list.map((node) => ({
      ...node,
      granted: bulkNodeMask(node, kind, restricted),
      children: node.children?.length ? walk(node.children) : node.children,
    }));
  return walk(nodes ?? []);
}

/**
 * 受限模式下的可编辑位掩码：后端在受限时只下发自己拥有的 `flags`，因此它就是可编辑范围。
 *
 * 注意不能用 `granted & flags`：`granted` 是目标角色的位，目标角色尚无该位时交集为空，
 * 会让租户管理员无法给角色新增任何权限。
 *
 * @param node 菜单节点
 * @returns 可编辑位掩码
 */
export function editableMask(node: PermissionNode): number {
  let owned = 0;
  for (const flag of node.flags ?? []) owned |= flag.value;
  return owned;
}

/**
 * 校验受限模式下是否越权（授予了原本未拥有的位）。
 *
 * @param before 修改前的权限树
 * @param after 修改后的权限树
 * @returns 越权的菜单名列表；空数组表示合规
 */
export function findRestrictedViolations(before: PermissionNode[], after: PermissionNode[]): string[] {
  const ownedById = new Map<number, number>();
  for (const node of flattenPermissionTree(before)) ownedById.set(node.id, node.granted);

  const violations: string[] = [];
  for (const node of flattenPermissionTree(after)) {
    const owned = ownedById.get(node.id) ?? 0;
    if ((node.granted & ~owned) !== 0) violations.push(node.displayName || node.name);
  }
  return violations;
}

/**
 * 权限串格式：`资源ID#权限位`，逗号分隔，只输出非零项（与 MVC SetPermission 一致）。
 *
 * @param nodes 权限树
 * @returns 权限串
 */
export function toPermissionString(nodes: PermissionNode[]): string {
  return flattenPermissionTree(nodes)
    .filter((node) => (node.granted ?? 0) !== 0)
    .map((node) => `${node.id}#${node.granted}`)
    .join(',');
}

/**
 * 已授权位数量（用于统计条）。
 *
 * @param nodes 权限树
 * @returns 已勾选的位数量
 */
export function countGrantedBits(nodes: PermissionNode[]): number {
  let count = 0;
  for (const node of flattenPermissionTree(nodes)) {
    for (const flag of node.flags ?? []) if ((node.granted & flag.value) !== 0) count += 1;
  }
  return count;
}
