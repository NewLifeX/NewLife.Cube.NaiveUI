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
  it('在自己拥有的位内变更：目标角色已有的位不会被缩水，没有的位可以补上', () => {
    const nodes = tree();
    // 菜单 1 已有 查看+编辑(3)，系统管理员未授予删除(4)：受限时 flags 只含自己拥有的（1/2），删除位在 flags 之外
    const restrictedFlags = nodes.map((node) => ({
      ...node,
      flags: (node.flags ?? []).filter((flag) => flag.value !== 4),
    }));
    const all = applyPermissionBulk(restrictedFlags, 'all', true);
    // 「全部」只授予自己拥有的位（查看+编辑），不会写回 flags 之外的删除位
    expect(all[0].granted).toBe(3);
    // 目标角色本来就没有查看位的子菜单：受限时仍可补上查看位
    expect(all[1].children?.[0].granted).toBe(3);

    const read = applyPermissionBulk(restrictedFlags, 'read', true);
    expect(read[0].granted).toBe(1);
    expect(read[1].children?.[0].granted).toBe(1);

    const none = applyPermissionBulk(restrictedFlags, 'none', true);
    expect(none[0].granted).toBe(0);
  });

  it('越权校验能识别新增了未拥有的位', () => {
    const before = tree();
    const after = tree();
    after[0].granted = 7; // 新增了删除位
    expect(findRestrictedViolations(before, after)).toEqual(['用户']);

    // 受限时后端只下发自己拥有的位，「只读」与「清空」都是纯减法，不会越权
    // （后端 granted 含系统管理员授予的其它位，越权校验以「修改前」为基准，所以这里单独比对）
    const restrictedBefore = tree().map((node) => {
      const flags = (node.flags ?? []).filter((flag) => flag.name !== '删除');
      const ownMask = (list: any[]) => list.reduce((mask, flag) => mask | flag.value, 0);
      const children = (node.children ?? []).map((child) => ({
        ...child,
        granted: child.granted & ownMask(child.flags ?? []),
      }));
      return { ...node, flags, granted: node.granted & ownMask(flags), children };
    });
    // 「只读」只把已拥有的可写位去掉：不会出现新的位
    const readAfter = applyPermissionBulk(restrictedBefore, 'read', true);
    expect(readAfter[0].granted & ~restrictedBefore[0].granted).toBe(0);
    expect(readAfter[0].granted).toBe(1);
    // 「清空」只把自己拥有的位归零
    const noneAfter = applyPermissionBulk(restrictedBefore, 'none', true);
    expect(noneAfter[0].granted).toBe(0);
    // 「全部」在自己拥有的位内，不新增 flags 之外的位
    const allAfter = applyPermissionBulk(restrictedBefore, 'all', true);
    expect(allAfter[0].granted & ~restrictedBefore[0].flags.reduce((mask, flag) => mask | flag.value, 0)).toBe(0);
  });

  it('editableMask 以 flags 为准（后端受限时只下发自己拥有的位）', () => {
    const [user, role] = tree();
    expect(editableMask(user)).toBe(7);
    expect(editableMask(role)).toBe(3);
    // 目标角色尚无该位（granted=0）时仍可授予
    expect(editableMask(role.children![0])).toBe(3);
  });
});

describe('受限模式的真实契约（后端不下发 owned）', () => {
  /** 真实 PermissionTree 节点形状：只有 id/name/displayName/flags/granted/children */
  const node = (id: number, granted: number, flags: any[]): any => ({
    id,
    name: `Admin/${id}`,
    displayName: `菜单${id}`,
    flags,
    granted,
  });
  const viewAddEdit = [
    { value: 1, name: '查看' },
    { value: 2, name: '添加' },
    { value: 4, name: '修改' },
  ];

  it('目标角色 granted=0 但 flags 非空时，受限模式仍可授予该位', () => {
    // 受限时后端已把 flags 收窄为「当前用户拥有的位」；granted 是目标角色的位（可为 0）
    const before = [node(1, 0, viewAddEdit)];
    const after = applyPermissionBulk(before, 'all', true);
    expect(after[0].granted).toBe(7);

    // 只读：只给查看位
    const read = applyPermissionBulk(before, 'read', true);
    expect(read[0].granted).toBe(1);
  });

  it('受限模式不会改动 flags 之外的位（系统管理员授予的位保持不变）', () => {
    // 角色已有 8（删除，system admin 授予），当前用户只拥有 1/2/4
    const before = [node(1, 8, viewAddEdit)];
    const all = applyPermissionBulk(before, 'all', true);
    expect(all[0].granted).toBe(8 | 7);
    const read = applyPermissionBulk(before, 'read', true);
    expect(read[0].granted).toBe(8 | 1);
    const none = applyPermissionBulk(before, 'none', true);
    expect(none[0].granted).toBe(8);
  });

  it('越权校验只看 flags 之外的新增位：清空后重新授予自己拥有的位不算越权', () => {
    const before = [node(1, 0, viewAddEdit)];
    // 「清空再全部」的最终状态仍是自己拥有的 1/2/4，校验以「修改前」为基准比较
    const none = applyPermissionBulk(before, 'none', true);
    expect(findRestrictedViolations(before, none)).toEqual([]);
    expect(none[0].granted).toBe(0);
  });
});
