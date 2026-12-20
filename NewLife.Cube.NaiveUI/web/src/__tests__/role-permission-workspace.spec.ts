// 角色权限工作区：切角色确认、保存闸门与迟到响应丢弃
import { describe, expect, it } from 'vitest';
import {
  RoleTreeLoadGuard,
  canSaveRolePermission,
  decideRoleSwitch,
  isRolePermissionDirty,
} from '@/utils/rolePermissionWorkspace';

describe('切换角色前确认', () => {
  it('有未保存改动时选择其他角色先确认', () => {
    expect(decideRoleSwitch(1, 2, true)).toBe('confirm');
  });

  it('没有未保存改动直接加载，选同一角色或空值不切换', () => {
    expect(decideRoleSwitch(1, 2, false)).toBe('load');
    expect(decideRoleSwitch(1, 1, true)).toBe('keep');
    expect(decideRoleSwitch(1, null, true)).toBe('keep');
  });
});

describe('保存按钮闸门', () => {
  it('权限串与基线不同才算 dirty', () => {
    expect(isRolePermissionDirty('1#3,2#1', '1#3,2#1')).toBe(false);
    expect(isRolePermissionDirty('1#7,2#1', '1#3,2#1')).toBe(true);
    expect(isRolePermissionDirty('', '1#1')).toBe(true);
  });

  it('只有已选角色、有改动且不在 saving 时才允许保存', () => {
    expect(canSaveRolePermission(1, true, false)).toBe(true);
    expect(canSaveRolePermission(1, false, false)).toBe(false);
    expect(canSaveRolePermission(1, true, true)).toBe(false);
    expect(canSaveRolePermission(null, true, false)).toBe(false);
    expect(canSaveRolePermission(undefined, true, false)).toBe(false);
    expect(canSaveRolePermission(0, true, false)).toBe(false);
  });

  it('保存成功只把提交时的权限串记为基线，等待期间的新勾选仍为 dirty', () => {
    let savedPayload = '1#1';
    let currentPayload = '1#3';
    expect(canSaveRolePermission(1, isRolePermissionDirty(currentPayload, savedPayload), false)).toBe(true);
    const submitted = currentPayload;
    let saving = true;
    currentPayload = '1#7';
    expect(canSaveRolePermission(1, isRolePermissionDirty(currentPayload, savedPayload), saving)).toBe(false);
    savedPayload = submitted;
    saving = false;
    expect(isRolePermissionDirty(currentPayload, savedPayload)).toBe(true);
    expect(canSaveRolePermission(1, isRolePermissionDirty(currentPayload, savedPayload), saving)).toBe(true);
  });
});

describe('权限树请求版本守卫', () => {
  it('新加载开始后旧版本一律失效', () => {
    const guard = new RoleTreeLoadGuard();
    const first = guard.begin(1);
    expect(guard.isCurrent(first, 1)).toBe(true);
    const second = guard.begin(2);
    expect(guard.currentVersion).toBe(second);
    expect(guard.isCurrent(second, 2)).toBe(true);
    expect(guard.isCurrent(first, 2)).toBe(false);
    expect(guard.isCurrent(second, 1)).toBe(false);
    const cleared = guard.begin(null);
    expect(guard.isCurrent(second, 2)).toBe(false);
    expect(guard.isCurrent(cleared, null)).toBe(true);
  });

  it('旧角色迟到的响应不会覆盖新角色已经写回的树', async () => {
    const guard = new RoleTreeLoadGuard();
    const trees = new Map<number, string>();
    let resolveOld!: (value: string) => void;
    const oldResponse = new Promise<string>((resolve) => {
      resolveOld = resolve;
    });

    async function load(roleId: number, response: Promise<string>): Promise<boolean> {
      const version = guard.begin(roleId);
      const tree = await response;
      if (!guard.isCurrent(version, roleId)) return false;
      trees.set(roleId, tree);
      return true;
    }

    const oldLoad = load(1, oldResponse);
    expect(await load(2, Promise.resolve('role-2-tree'))).toBe(true);
    expect(trees.get(2)).toBe('role-2-tree');

    resolveOld('role-1-tree-late');
    expect(await oldLoad).toBe(false);
    expect(trees.get(1)).toBeUndefined();
    expect(trees.get(2)).toBe('role-2-tree');
  });
});
