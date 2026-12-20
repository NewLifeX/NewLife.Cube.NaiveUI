// 用户角色草稿：每行独立基线，保存一行不清除其他行的未保存选择
import { describe, expect, it } from 'vitest';
import {
  buildRoleBaselines,
  commitRoleSelection,
  isRoleSelectionDirty,
  normalizeRoleIds,
  reconcileRoleDirty,
  roleSelectionSnapshot,
  type RoleDraftRow,
} from '@/utils/userRoleDraft';

function makeRows(): RoleDraftRow[] {
  return [
    { id: 1, roleId: 1, roleIds: [2, 1] },
    { id: 2, roleId: 2, roleIds: [3] },
    { id: 3, roleId: null, roleIds: [] },
  ];
}

describe('角色选择归一化', () => {
  it('角色组支持数组和逗号串，去重、升序、过滤无效编号', () => {
    expect(normalizeRoleIds('3, 1,2,1,0,-1,bad')).toEqual([1, 2, 3]);
    expect(normalizeRoleIds([3, '1', 3, null, 0, -2, 'x'])).toEqual([1, 3]);
    expect(normalizeRoleIds('')).toEqual([]);
    expect(normalizeRoleIds(null)).toEqual([]);
  });

  it('快照复制角色组，后续编辑原行不影响已保存基线', () => {
    const rows = makeRows();
    const baselines = buildRoleBaselines(rows);
    const snapshot = roleSelectionSnapshot(rows[0]);
    rows[0].roleIds.push(99);
    expect(baselines.get(1)?.roleIds).toEqual([1, 2]);
    expect(snapshot.roleIds).toEqual([1, 2]);
    expect(baselines.get(2)).toEqual({ roleId: 2, roleIds: [3] });
  });
});

describe('单行 dirty 判定', () => {
  it('主角色变化、角色组集合变化算 dirty，角色组顺序不同不算', () => {
    const baseline = { roleId: 2, roleIds: [1, 2] };
    expect(isRoleSelectionDirty({ roleId: 2, roleIds: [2, 1] }, baseline)).toBe(false);
    expect(isRoleSelectionDirty({ roleId: 3, roleIds: [1, 2] }, baseline)).toBe(true);
    expect(isRoleSelectionDirty({ roleId: 2, roleIds: [1, 2, 3] }, baseline)).toBe(true);
    expect(isRoleSelectionDirty({ roleId: 2, roleIds: [1] }, baseline)).toBe(true);
    expect(isRoleSelectionDirty({ roleId: 0, roleIds: [] }, { roleId: null, roleIds: [] })).toBe(false);
    expect(isRoleSelectionDirty({ roleId: 2, roleIds: [] }, undefined)).toBe(true);
  });

  it('改回基线后该行自动取消 dirty', () => {
    const rows = makeRows();
    const baselines = buildRoleBaselines(rows);
    const dirty = new Map<number, RoleDraftRow>();
    rows[1].roleIds = [3, 4];
    expect(reconcileRoleDirty(dirty, rows[1], baselines)).toBe(true);
    expect([...dirty.keys()]).toEqual([2]);
    rows[1].roleIds = [3];
    expect(reconcileRoleDirty(dirty, rows[1], baselines)).toBe(false);
    expect([...dirty.keys()]).toEqual([]);
  });
});

describe('保存成功只提交当前行', () => {
  it('保存第 1 行后只更新它的基线并清除它的 dirty，第 2 行未保存选择保持不变', () => {
    const rows = makeRows();
    const baselines = buildRoleBaselines(rows);
    const dirty = new Map<number, RoleDraftRow>();

    rows[0].roleId = 5;
    rows[0].roleIds = [2, 4];
    rows[1].roleId = 7;
    rows[1].roleIds = [4, 3];
    reconcileRoleDirty(dirty, rows[0], baselines);
    reconcileRoleDirty(dirty, rows[1], baselines);
    expect([...dirty.keys()]).toEqual([1, 2]);

    const otherBaseline = baselines.get(2);
    const submitted = roleSelectionSnapshot(rows[0]);
    const stillDirty = commitRoleSelection(baselines, dirty, rows, 1, submitted);

    expect(stillDirty).toBe(false);
    expect(baselines.get(1)).toEqual({ roleId: 5, roleIds: [2, 4] });
    expect(baselines.get(2)).toBe(otherBaseline);
    expect(baselines.get(2)).toEqual({ roleId: 2, roleIds: [3] });
    expect(dirty.has(1)).toBe(false);
    expect(dirty.has(2)).toBe(true);
    expect(dirty.get(2)).toBe(rows[1]);
    expect(rows[1].roleId).toBe(7);
    expect(rows[1].roleIds).toEqual([4, 3]);
  });

  it('等待响应期间再次修改同一行：提交旧快照后仍保持 dirty，不能误清最新选择', () => {
    const rows = makeRows();
    const baselines = buildRoleBaselines(rows);
    const dirty = new Map<number, RoleDraftRow>();
    rows[0].roleId = 5;
    reconcileRoleDirty(dirty, rows[0], baselines);
    const submitted = roleSelectionSnapshot(rows[0]);

    rows[0].roleId = 6;
    reconcileRoleDirty(dirty, rows[0], baselines);
    expect(commitRoleSelection(baselines, dirty, rows, 1, submitted)).toBe(true);
    expect(baselines.get(1)?.roleId).toBe(5);
    expect(dirty.has(1)).toBe(true);
    expect(rows[0].roleId).toBe(6);
  });

  it('异步失败时不调用提交逻辑，已保存基线与所有未保存选择保持原样', () => {
    const rows = makeRows();
    const baselines = buildRoleBaselines(rows);
    const dirty = new Map<number, RoleDraftRow>();
    rows[0].roleId = 5;
    rows[1].roleIds = [3, 9];
    reconcileRoleDirty(dirty, rows[0], baselines);
    reconcileRoleDirty(dirty, rows[1], baselines);
    const before = new Map([...baselines].map(([id, value]) => [id, roleSelectionSnapshot(value)]));

    // 模拟 saveRow 的 catch：没有调用 commitRoleSelection。
    expect(dirty.has(1) && dirty.has(2)).toBe(true);
    expect(baselines).toEqual(before);
    expect(rows[0].roleId).toBe(5);
    expect(rows[1].roleIds).toEqual([3, 9]);
  });
});
