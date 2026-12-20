/**
 * 用户角色分配页的草稿逻辑。
 *
 * 每行保存独立的已保存基线，只有该行保存成功才更新该行基线；
 * 其他行的选择和 dirty 状态不受影响。
 */

/** 一行用户的主角色与角色组选择 */
export interface RoleSelection {
  roleId: number | null;
  roleIds: number[];
}

/** 带用户编号的角色草稿行 */
export interface RoleDraftRow extends RoleSelection {
  id: number;
}

/** 读取基线所需的只读映射能力 */
export type RoleBaselineMap = Pick<Map<number, RoleSelection>, 'get' | 'set'>;

/** 维护 dirty 行所需的映射能力（Vue reactive Map 也满足） */
export type RoleDirtyMap = Pick<Map<number, RoleDraftRow>, 'get' | 'set' | 'delete'>;

/**
 * 把后端返回的角色组（数组或逗号串）归一为升序、去重、仅正数的编号列表。
 *
 * @param value 后端字段值
 * @returns 归一后的角色编号
 */
export function normalizeRoleIds(value: unknown): number[] {
  let list: number[];
  if (Array.isArray(value)) {
    list = value.map(Number);
  } else {
    const text = String(value ?? '').trim();
    list = text ? text.split(',').map((item) => Number(item.trim())) : [];
  }
  return Array.from(new Set(list.filter((item) => Number.isFinite(item) && item > 0))).sort((a, b) => a - b);
}

/**
 * 复制一行当前选择作为稳定快照，后续选择变化不影响它。
 *
 * @param row 用户行或已保存选择
 * @returns 归一后的新对象
 */
export function roleSelectionSnapshot(row: RoleSelection): RoleSelection {
  const roleId = Number(row.roleId ?? 0);
  return {
    roleId: Number.isFinite(roleId) && roleId > 0 ? roleId : null,
    roleIds: normalizeRoleIds(row.roleIds),
  };
}

/**
 * 当前选择相对该行基线是否有变化。
 *
 * @param row 当前可编辑的用户行
 * @param baseline 该行最近一次加载或保存成功的基线
 * @returns 主角色或角色组集合不同返回 true；缺少基线按有改动处理
 */
export function isRoleSelectionDirty(row: RoleSelection, baseline: RoleSelection | undefined): boolean {
  if (!baseline) return true;
  const current = roleSelectionSnapshot(row);
  const saved = roleSelectionSnapshot(baseline);
  if (current.roleId !== saved.roleId) return true;
  return current.roleIds.length !== saved.roleIds.length || current.roleIds.some((id, index) => id !== saved.roleIds[index]);
}

/**
 * 为一次列表加载生成每行独立的基线快照。
 *
 * @param rows 已加载的用户行
 * @returns 用户编号到选择快照的映射
 */
export function buildRoleBaselines(rows: readonly RoleDraftRow[]): Map<number, RoleSelection> {
  const baselines = new Map<number, RoleSelection>();
  for (const row of rows) baselines.set(row.id, roleSelectionSnapshot(row));
  return baselines;
}

/**
 * 重新比较单行与基线，并同步该行的 dirty 标记。
 *
 * @param dirty 当前 dirty 行映射
 * @param row 刚编辑的用户行
 * @param baselines 已保存基线
 * @returns 该行是否仍有未保存改动
 */
export function reconcileRoleDirty(dirty: RoleDirtyMap, row: RoleDraftRow, baselines: RoleBaselineMap): boolean {
  const changed = isRoleSelectionDirty(row, baselines.get(row.id));
  if (changed) dirty.set(row.id, row);
  else dirty.delete(row.id);
  return changed;
}

/**
 * 单行保存成功后，只提交这一行的基线并按最新选择重算该行 dirty。
 *
 * @param baselines 每行基线映射（原地只改 rowId 对应的那一项）
 * @param dirty 当前 dirty 行映射
 * @param rows 当前列表行
 * @param rowId 保存成功的用户编号
 * @param submitted 实际提交的选择快照
 * @returns 保存返回后该行是否仍比新基线有改动（例如等待响应期间又编辑过）
 */
export function commitRoleSelection(
  baselines: RoleBaselineMap,
  dirty: RoleDirtyMap,
  rows: readonly RoleDraftRow[],
  rowId: number,
  submitted: RoleSelection,
): boolean {
  baselines.set(rowId, roleSelectionSnapshot(submitted));
  const current = rows.find((row) => row.id === rowId);
  if (!current) {
    dirty.delete(rowId);
    return false;
  }
  return reconcileRoleDirty(dirty, current, baselines);
}
