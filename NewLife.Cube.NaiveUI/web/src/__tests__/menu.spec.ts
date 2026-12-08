import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import {
  filterMenus,
  findMenuByPath,
  findMenuChain,
  flattenMenus,
  isMenuSearchable,
  leafMenus,
  resolveListPageHeader,
  resolveMenuIcon,
  type MenuItemWithRemark,
  type MenuItemWithSearchable,
} from '@/utils/menu';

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

  it('列表页头左侧取当前菜单名，右侧取菜单备注', () => {
    const remarkMenus = [
      {
        id: 30,
        name: 'Student',
        displayName: '学生',
        parentId: 0,
        url: '/School/Student',
        remark: '学生档案与班级信息',
        visible: true,
        children: [],
      },
      {
        id: 31,
        name: 'Class',
        displayName: '班级',
        parentId: 0,
        url: '/School/Class',
        remark: '   ',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(remarkMenus, '/School/Student')).toEqual({
      title: '学生',
      remark: '学生档案与班级信息',
    });
    expect(resolveListPageHeader(remarkMenus, '/School/Class')).toEqual({ title: '班级', remark: '' });
  });

  it('列表页头路径匹配保持大小写、末尾斜杠与后缀兼容', () => {
    const remarkMenus = menus.map((item) => ({ ...item })) as MenuItemWithRemark[];
    const student = flattenMenus(remarkMenus).find((item) => item.url === '/School/Student') as MenuItemWithRemark;
    student.remark = '学生备注';

    expect(resolveListPageHeader(remarkMenus, '/school/student/')).toEqual({ title: '学生', remark: '学生备注' });
    expect(resolveListPageHeader(remarkMenus, '/tenant/School/Student')).toEqual({ title: '学生', remark: '学生备注' });
  });

  it('列表页头按候选路径顺序匹配，兼容固定路由的实体路径', () => {
    const remarkMenus = [
      {
        id: 40,
        name: 'ModelTable',
        displayName: '模型表',
        parentId: 0,
        url: '/Cube/ModelTable',
        remark: '库表结构映射',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(remarkMenus, ['/Cube/ModelTable', '/admin/model'])).toEqual({
      title: '模型表',
      remark: '库表结构映射',
    });
    // 固定路由 meta 指向的实体路径优先；路由路径本身不能误命中其它菜单
    expect(resolveListPageHeader(remarkMenus, ['/missing', '/admin/model'])).toEqual({ title: '', remark: '' });
  });

  it('列表页头允许隐藏菜单作为标题来源，空值由界面隐藏', () => {
    const hiddenMenus = [
      {
        id: 50,
        name: 'UserOnline',
        displayName: '用户在线',
        parentId: 0,
        url: '/Admin/UserOnline',
        remark: '仅管理员可见',
        visible: false,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(hiddenMenus, '/Admin/UserOnline')).toEqual({
      title: '用户在线',
      remark: '仅管理员可见',
    });
    expect(resolveListPageHeader(hiddenMenus, '/Unknown')).toEqual({ title: '', remark: '' });

    const duplicateMenus = [
      { ...hiddenMenus[0], visible: true, displayName: '用户在线（正式）', remark: '正式菜单备注' },
      hiddenMenus[0],
    ] as MenuItemWithRemark[];
    expect(resolveListPageHeader(duplicateMenus, '/Admin/UserOnline')).toEqual({
      title: '用户在线（正式）',
      remark: '正式菜单备注',
    });
  });

  it('列表页头不采用 ~ 快捷入口的名称', () => {
    const quickMenus = [
      {
        id: 60,
        name: '~Student',
        displayName: '~学生快捷',
        parentId: 0,
        url: '/School/Student',
        remark: '快捷入口备注',
        visible: true,
        children: [],
      },
      {
        id: 61,
        name: 'Student',
        displayName: '学生',
        parentId: 0,
        url: '/School/Student',
        remark: '正式菜单备注',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(quickMenus, '/School/Student')).toEqual({
      title: '学生',
      remark: '正式菜单备注',
    });
  });

  it('列表页头优先精确路径，不让较短后缀菜单抢占', () => {
    const edgeMenus = [
      {
        id: 70,
        name: 'ShortStudent',
        displayName: '短路径学生',
        parentId: 0,
        url: '/Student',
        remark: '短路径备注',
        visible: true,
        children: [],
      },
      {
        id: 71,
        name: 'Student',
        displayName: '学生',
        parentId: 0,
        url: '/School/Student',
        remark: '精确路径备注',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    // 其它页面仍保持原有“先命中后缀”的行为，仅页头改为精确优先
    expect(findMenuByPath(edgeMenus, '/School/Student')?.name).toBe('ShortStudent');
    expect(resolveListPageHeader(edgeMenus, '/School/Student')).toEqual({
      title: '学生',
      remark: '精确路径备注',
    });
  });

  it('列表页头隐藏菜单的精确路径优先于可见菜单的后缀', () => {
    const edgeMenus = [
      {
        id: 80,
        name: 'ShortStudent',
        displayName: '短路径学生',
        parentId: 0,
        url: '/Student',
        remark: '短路径备注',
        visible: true,
        children: [],
      },
      {
        id: 81,
        name: 'HiddenStudent',
        displayName: '隐藏精确学生',
        parentId: 0,
        url: '/School/Student',
        remark: '隐藏精确备注',
        visible: false,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(edgeMenus, '/School/Student')).toEqual({
      title: '隐藏精确学生',
      remark: '隐藏精确备注',
    });
  });

  it('列表页头后缀兜底选择最长匹配 URL，同 URL 时可见优先', () => {
    const edgeMenus = [
      {
        id: 110,
        name: 'ShortStudent',
        displayName: '短路径学生',
        parentId: 0,
        url: '/Student',
        remark: '短路径备注',
        visible: true,
        children: [],
      },
      {
        id: 111,
        name: 'HiddenStudent',
        displayName: '隐藏长路径学生',
        parentId: 0,
        url: '/School/Student',
        remark: '隐藏长路径备注',
        visible: false,
        children: [],
      },
    ] as MenuItemWithRemark[];

    // 两个都是后缀：隐藏的 /School/Student 比可见的 /Student 更长，应选更长者
    expect(resolveListPageHeader(edgeMenus, '/tenant/School/Student')).toEqual({
      title: '隐藏长路径学生',
      remark: '隐藏长路径备注',
    });

    const sameUrlMenus = [
      { ...edgeMenus[1], id: 112, displayName: '隐藏后缀学生', remark: '隐藏后缀备注' },
      { ...edgeMenus[1], id: 113, displayName: '可见后缀学生', remark: '可见后缀备注', visible: true },
    ] as MenuItemWithRemark[];
    // 后缀 URL 相同：可见优先
    expect(resolveListPageHeader(sameUrlMenus, '/tenant/School/Student')).toEqual({
      title: '可见后缀学生',
      remark: '可见后缀备注',
    });
  });

  it('列表页头相同完整 URL 时可见菜单优先', () => {
    const edgeMenus = [
      {
        id: 90,
        name: 'HiddenStudent',
        displayName: '隐藏学生',
        parentId: 0,
        url: '/School/Student',
        remark: '隐藏备注',
        visible: false,
        children: [],
      },
      {
        id: 91,
        name: 'VisibleStudent',
        displayName: '可见学生',
        parentId: 0,
        url: '/School/Student',
        remark: '可见备注',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(edgeMenus, '/School/Student')).toEqual({
      title: '可见学生',
      remark: '可见备注',
    });
  });

  it('列表页头显示名 trim 后为空时回退 name', () => {
    const blankMenus = [
      {
        id: 100,
        name: '  StudentKey  ',
        displayName: '   ',
        parentId: 0,
        url: '/School/Student',
        remark: '  备注  ',
        visible: true,
        children: [],
      },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(blankMenus, '/School/Student')).toEqual({
      title: 'StudentKey',
      remark: '备注',
    });
  });

  it('FontAwesome 图标映射', () => {
    expect(resolveMenuIcon('fa-user')).toBe('icon-user');
    expect(resolveMenuIcon('fa-unknown')).toBe('');
    expect(resolveMenuIcon(undefined)).toBe('');
  });
});

describe('菜单搜索 searchable=false 排除', () => {
  const tree = [
    {
      id: 1,
      name: 'Tenant',
      displayName: '租户管理',
      parentId: 0,
      url: '/Admin/Tenant',
      visible: true,
      children: [
        { id: 2, name: 'TenantUser', displayName: '租户成员', parentId: 1, url: '/Admin/TenantUser', visible: true, searchable: false, pinYin: 'zuhuchengyuan', initials: 'zhcy', children: [] },
        { id: 3, name: 'TenantRole', displayName: '租户角色', parentId: 1, url: '/Admin/TenantRole', visible: true, children: [] },
      ],
    },
    { id: 4, name: 'Quick', displayName: '快捷成员', parentId: 0, url: '/Quick/Member', visible: true, searchable: false, children: [] },
    { id: 5, name: 'HiddenPlain', displayName: '隐藏成员', parentId: 0, url: '/Hidden/Plain', visible: false, children: [] },
  ] as MenuItemWithSearchable[];

  const names = (items: MenuItem[]) => flattenMenus(items).map((item) => item.name);

  it('显式 searchable=false 不被名称、显示名、拼音与首字母命中', () => {
    expect(names(filterMenus(tree, '成员'))).toEqual([]);
    expect(names(filterMenus(tree, 'TenantUser'))).toEqual([]);
    expect(names(filterMenus(tree, 'zuhuchengyuan'))).toEqual([]);
    expect(names(filterMenus(tree, 'zhcy'))).toEqual([]);
  });

  it('可搜索的同级菜单照常命中，目录命中的子树也不带出不可搜索节点', () => {
    expect(names(filterMenus(tree, '租户角色'))).toEqual(['Tenant', 'TenantRole']);
    expect(names(filterMenus(tree, '租户管理'))).toEqual(['Tenant', 'TenantRole']);
  });

  it('不可搜索的目录在有可搜索后代命中时只作祖先容器保留', () => {
    const nested = [
      {
        id: 10,
        name: 'Group',
        displayName: '分组',
        parentId: 0,
        url: '/Group',
        visible: true,
        searchable: false,
        children: [{ id: 11, name: 'Leaf', displayName: '叶子', parentId: 10, url: '/Group/Leaf', visible: true, children: [] }],
      },
    ] as MenuItemWithSearchable[];
    expect(names(filterMenus(nested, '分组'))).toEqual([]);
    expect(names(filterMenus(nested, '叶子'))).toEqual(['Group', 'Leaf']);
  });

  it('命中状态不穿过 searchable=false 的目录：A 命中不带回 B 与 B 下的 C，除非 C 自身命中', () => {
    const abc = [
      {
        id: 1,
        name: 'A',
        displayName: '运维中心',
        parentId: 0,
        url: '/Ops',
        visible: true,
        children: [
          {
            id: 2,
            name: 'B',
            displayName: '审计分组',
            parentId: 1,
            url: '/Ops/Audit',
            visible: true,
            searchable: false,
            children: [{ id: 3, name: 'C', displayName: '日志查看', parentId: 2, url: '/Ops/Audit/Log', visible: true, children: [] }],
          },
          { id: 4, name: 'D', displayName: '监控', parentId: 1, url: '/Ops/Monitor', visible: true, children: [] },
        ],
      },
    ] as MenuItemWithSearchable[];

    // A 命中：保留可搜索的直接子项 D，B 被排除，命中状态不会穿过 B 带回 C
    expect(names(filterMenus(abc, '运维中心'))).toEqual(['A', 'D']);
    // C 自身命中：B 仅作祖先容器保留
    expect(names(filterMenus(abc, '日志'))).toEqual(['A', 'B', 'C']);
    // B 自身不可被搜索命中，D 的兄弟也不受影响
    expect(names(filterMenus(abc, '审计'))).toEqual([]);
    expect(names(filterMenus(abc, '监控'))).toEqual(['A', 'D']);
    // 空关键字不受 searchable 影响
    expect(names(filterMenus(abc, ''))).toEqual(['A', 'B', 'C', 'D']);
  });

  it('空关键字时 searchable 不影响菜单渲染，隐藏菜单既有行为不变', () => {
    expect(filterMenus(tree, '  ').map((item) => item.name)).toEqual(['Tenant', 'Quick']);
    expect(names(filterMenus(tree, ''))).toContain('TenantUser');
    // 未标记 searchable 的隐藏菜单依旧不参与菜单渲染与搜索
    expect(names(filterMenus(tree, '隐藏成员'))).toEqual([]);
  });

  it('页头匹配、面包屑与路径查找不受 searchable 影响', () => {
    const withRemark = tree.map((item) => ({ ...item })) as MenuItemWithRemark[];
    const member = flattenMenus(withRemark).find((item) => item.name === 'TenantUser') as MenuItemWithRemark;
    member.remark = '租户成员备注';
    expect(resolveListPageHeader(withRemark, '/Admin/TenantUser')).toEqual({ title: '租户成员', remark: '租户成员备注' });
    expect(findMenuByPath(withRemark, '/Admin/TenantUser')?.name).toBe('TenantUser');
    expect(findMenuChain(withRemark, '/Admin/TenantUser').map((item) => item.name)).toEqual(['Tenant', 'TenantUser']);
    expect(leafMenus(withRemark).map((item) => item.name)).toContain('TenantUser');
  });

  it('isMenuSearchable 只排除显式 false', () => {
    expect(isMenuSearchable({ id: 1 } as MenuItem)).toBe(true);
    expect(isMenuSearchable({ id: 1, searchable: true } as MenuItemWithSearchable)).toBe(true);
    expect(isMenuSearchable({ id: 1, searchable: false } as MenuItemWithSearchable)).toBe(false);
    expect(isMenuSearchable({ id: 1, visible: false } as MenuItem)).toBe(true);
  });
});
