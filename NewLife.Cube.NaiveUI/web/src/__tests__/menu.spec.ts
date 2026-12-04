import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { filterMenus, findMenuByPath, findMenuChain, flattenMenus, leafMenus, resolveMenuIcon } from '@/utils/menu';

const menus = [
  {
    id: 1,
    name: 'School',
    displayName: '教务系统',
    parentId: 0,
    url: '/School',
    children: [
      { id: 2, name: 'Class', displayName: '班级', parentId: 1, url: '/School/Class' },
      { id: 3, name: 'Student', displayName: '学生', parentId: 1, url: '/School/Student' },
    ],
  },
  {
    id: 4,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    children: [{ id: 5, name: 'User', displayName: '用户', parentId: 4, url: '/Admin/User' }],
  },
] as MenuItem[];

describe('菜单工具', () => {
  it('扁平化包含所有层级', () => {
    expect(flattenMenus(menus).map((item) => item.name)).toEqual(['School', 'Class', 'Student', 'Admin', 'User']);
  });

  it('关键字过滤保留祖先链', () => {
    const result = filterMenus(menus, '学');
    expect(result).toHaveLength(1);
    expect(result[0].displayName).toBe('教务系统');
    expect(result[0].children?.map((item) => item.displayName)).toEqual(['学生']);
  });

  it('目录命中时保留完整子树', () => {
    const result = filterMenus(menus, '教务');
    expect(result[0].children).toHaveLength(2);
  });

  it('空关键字返回原树', () => {
    expect(filterMenus(menus, '  ')).toBe(menus);
  });

  it('过滤 ~ 快捷入口根菜单', () => {
    const withQuick = [
      ...menus,
      { id: 20, name: '~quick', displayName: '快捷入口', parentId: 0, url: '/quick' },
      { id: 21, name: 'QuickUser', displayName: '~用户快捷', parentId: 0, url: '/quick/user' },
    ] as MenuItem[];
    expect(filterMenus(withQuick, '').map((item) => item.name)).toEqual(['School', 'Admin']);
    expect(leafMenus(withQuick).map((item) => item.name)).not.toContain('~quick');
  });

  it('面包屑链按路径回溯', () => {
    expect(findMenuChain(menus, '/School/Student').map((item) => item.displayName)).toEqual(['教务系统', '学生']);
    expect(findMenuChain(menus, '/Unknown')).toEqual([]);
  });

  it('叶子菜单只含有 URL 的节点', () => {
    expect(leafMenus(menus).map((item) => item.url)).toEqual(['/School', '/School/Class', '/School/Student', '/Admin', '/Admin/User']);
  });

  it('拼音全拼与首字母命中', () => {
    const pinyinMenus = [
      { id: 9, name: 'User', displayName: '用户管理', parentId: 0, url: '/Admin/User', visible: true, pinYin: 'yonghuguanli', initials: 'yhdl', children: [] },
    ] as MenuItem[];
    expect(filterMenus(pinyinMenus, 'yonghu').map((item) => item.name)).toEqual(['User']);
    expect(filterMenus(pinyinMenus, 'yhdl').map((item) => item.name)).toEqual(['User']);
    expect(filterMenus(pinyinMenus, '不存在')).toEqual([]);
  });

  it('visible=false 的菜单不渲染', () => {
    const hiddenMenus = [
      { id: 1, name: 'A', displayName: 'A', parentId: 0, url: '/a', visible: true, children: [] },
      { id: 2, name: 'B', displayName: 'B', parentId: 0, url: '/b', visible: false, children: [] },
    ] as MenuItem[];
    expect(filterMenus(hiddenMenus, '').map((item) => item.name)).toEqual(['A']);
  });

  it('按路径查找菜单节点', () => {
    expect(findMenuByPath(menus, '/School/Student')?.name).toBe('Student');
    expect(findMenuByPath(menus, '/missing')).toBeNull();
  });

  it('FontAwesome 图标映射', () => {
    expect(resolveMenuIcon('fa-user')).toBe('icon-user');
    expect(resolveMenuIcon('fa-unknown')).toBe('');
    expect(resolveMenuIcon(undefined)).toBe('');
  });
});
