import { describe, expect, it } from 'vitest';
import {
  applyPermissionBulk,
  countGrantedBits,
  editableMask,
  findRestrictedViolations,
  flattenPermissionTree,
  isReadOnlyFlag,
  targetMask,
  toPermissionString,
  type PermissionNode,
} from '@/utils/permissionTree';

/**
 * 测试用权限树：
 * - 菜单 1：查看(1) / 编辑(2) / 删除(4)
 * - 菜单 2：查看(1) / 编辑(2)，子菜单 3 继承同样的位
 */
const tree = (): PermissionNode[] => [
  {
    id: 1,
    name: 'Admin/User',
    displayName: '用户',
    flags: [
      { value: 1, name: '查看' },
      { value: 2, name: '编辑' },
      { value: 4, name: '删除' },
    ],
    granted: 3,
  },
  {
    id: 2,
    name: 'Admin/Role',
    displayName: '角色',
    flags: [
      { value: 1, name: '查看' },
      { value: 2, name: '编辑' },
    ],
    granted: 1,
    children: [
      {
        id: 3,
        name: 'Admin/Role/Permission',
        displayName: '角色权限',
        flags: [
          { value: 1, name: '查看' },
          { value: 2, name: '编辑' },
        ],
        granted: 0,
      },
    ],
  },
];

describe('权限位判定', () => {
  it('按位名识别只读位，位名不可识别时回退内建查看位', () => {
    expect(isReadOnlyFlag({ value: 1, name: '查看' })).toBe(true);
    expect(isReadOnlyFlag({ value: 8, name: 'Detail' })).toBe(true);
    expect(isReadOnlyFlag({ value: 2, name: '编辑' })).toBe(false);
    expect(isReadOnlyFlag({ value: 4, name: '删除' })).toBe(false);
    expect(isReadOnlyFlag({ value: 1, name: '' })).toBe(true);
    expect(isReadOnlyFlag({ value: 32, name: '' })).toBe(false);
  });

  it('整棵树的遍历保持父子顺序，权限串只输出非零项', () => {
    const nodes = tree();
    expect(flattenPermissionTree(nodes).map((node) => node.id)).toEqual([1, 2, 3]);
    expect(toPermissionString(nodes)).toBe('1#3,2#1');
    expect(countGrantedBits(nodes)).toBe(3);
  });
});

describe('整菜单快捷操作（SPA-49r）', () => {
  it('全部权限按菜单可用位授权，只读权限只保留查看位，清空归零', () => {
    const all = applyPermissionBulk(tree(), 'all');
    expect(all.map((node) => node.granted)).toEqual([7, 3]);
    expect(all[1].children?.[0].granted).toBe(3);

    const read = applyPermissionBulk(tree(), 'read');
    expect(read.map((node) => node.granted)).toEqual([1, 1]);
    expect(read[1].children?.[0].granted).toBe(1);

    const none = applyPermissionBulk(tree(), 'none');
    expect(none.every((node) => node.granted === 0 && (node.children ?? []).every((child) => child.granted === 0))).toBe(true);
  });

  it('不修改入参，便于撤销与重复调用', () => {
    const nodes = tree();
    applyPermissionBulk(nodes, 'none');
    expect(nodes[0].granted).toBe(3);
    expect(nodes[1].children?.[0].granted).toBe(0);
  });

  it('targetMask 对只读位取并集，清空为空掩码', () => {
    const [user] = tree();
    expect(targetMask(user, 'all')).toBe(7);
    expect(targetMask(user, 'read')).toBe(1);
    expect(targetMask(user, 'none')).toBe(0);
  });
});

describe('受限模式（租户管理员）', () => {
  it('只能改动自己拥有的位，不能凭空授予', () => {
    const nodes = tree();
    // 菜单 1 当前只有查看+编辑(3)，「全部」不能补上删除(4)
    const all = applyPermissionBulk(nodes, 'all', true);
    expect(all[0].granted).toBe(3);
    // 菜单 2 只有查看(1)，授予全部也只能停在自己拥有的范围内
    expect(all[1].granted).toBe(1);
    expect(all[1].children?.[0].granted).toBe(0);

    // 只读：去掉已拥有的可写位
    const read = applyPermissionBulk(nodes, 'read', true);
    expect(read[0].granted).toBe(1);
    expect(read[1].granted).toBe(1);

    // 清空：只清自己的位（位值本身也是自己拥有，结果同样归零）
    const none = applyPermissionBulk(nodes, 'none', true);
    expect(none[0].granted).toBe(0);
  });

  it('越权校验能识别新增了未拥有的位', () => {
    const before = tree();
    const after = tree();
    after[0].granted = 7; // 新增了删除位
    expect(findRestrictedViolations(before, after)).toEqual(['用户']);

    const legal = applyPermissionBulk(before, 'read', true);
    expect(findRestrictedViolations(before, legal)).toEqual([]);
  });

  it('editableMask 只包含已拥有的位', () => {
    const [user, role] = tree();
    expect(editableMask(user)).toBe(3);
    expect(editableMask(role)).toBe(1);
    expect(editableMask(role.children![0])).toBe(0);
  });
});
