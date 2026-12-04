/**
 * 菜单工具：扁平化、关键字搜索（保留祖先）、路径面包屑。
 */
import type { MenuItem } from '@newlifex/cube';

/** 扁平化菜单树（深度优先，跳过目录节点无 URL 的情况由调用方判断） */
export function flattenMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      result.push(item);
      if (item.children?.length) walk(item.children as MenuItem[]);
    }
  };
  walk(menus ?? []);
  return result;
}

/** 是否为快捷入口（后端用 `~` 前缀标记，不进入主菜单） */
export function isQuickEntry(item: MenuItem): boolean {
  return String(item.name ?? '').startsWith('~') || String(item.displayName ?? '').startsWith('~');
}

/** 菜单是否可见（后端 visible=false 的节点不渲染） */
export function isMenuVisible(item: MenuItem): boolean {
  return item.visible !== false && !isQuickEntry(item);
}

/** 菜单搜索文本：名称 + 显示名 + 拼音全拼 + 首字母 */
export function menuSearchText(item: MenuItem): string {
  return `${item.name ?? ''} ${item.displayName ?? ''} ${item.pinYin ?? ''} ${item.initials ?? ''}`.toLowerCase();
}

/**
 * 按关键字过滤菜单树，保留命中节点的祖先链。
 *
 * 支持名称、拼音全拼（pinYin）与首字母（initials），并剔除 visible=false 的节点；
 * 目录命中时保留完整子树。
 *
 * @param menus 菜单树
 * @param keyword 关键字（空则原样返回可见节点）
 * @returns 过滤后的菜单树
 */
export function filterMenus(menus: MenuItem[], keyword: string): MenuItem[] {
  const source = menus ?? [];
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text && flattenMenus(source).every(isMenuVisible)) return source;

  const walk = (items: MenuItem[]): MenuItem[] => {
    const result: MenuItem[] = [];
    for (const item of items) {
      if (!isMenuVisible(item)) continue;
      const hit = !!text && menuSearchText(item).includes(text);
      const children = item.children?.length ? walk(item.children as MenuItem[]) : [];
      // 目录命中时保留完整（可见）子树，避免结果藏在折叠分组里
      const nextChildren = hit && item.children?.length ? filterMenus(item.children, '') : children;
      if (!text || hit || nextChildren.length) {
        if (nextChildren.length) {
          result.push({ ...item, children: nextChildren });
        } else if (item.children?.length) {
          // 命中目录但子级不可见/都被过滤时，保留空数组以维持树结构
          result.push({ ...item, children: [] });
        } else {
          const { children: _ignored, ...rest } = item;
          result.push(rest as MenuItem);
        }
      }
    }
    return result;
  };
  return walk(source);
}

/**
 * 查找路径对应的菜单节点链（根 → 当前）。
 *
 * @param menus 菜单树
 * @param path 当前路径，如 /School/Student
 * @returns 菜单链；未命中返回空数组
 */
export function findMenuChain(menus: MenuItem[], path: string): MenuItem[] {
  const target = (path ?? '').toLowerCase().replace(/\/+$/, '');
  const walk = (items: MenuItem[], chain: MenuItem[]): MenuItem[] | null => {
    for (const item of items) {
      if (!isMenuVisible(item)) continue;
      const nextChain = [...chain, item];
      const url = (item.url ?? '').toLowerCase().replace(/\/+$/, '');
      if (url && target.endsWith(url)) return nextChain;
      if (item.children?.length) {
        const found = walk(item.children as MenuItem[], nextChain);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(menus ?? [], []) ?? [];
}

/** 叶子菜单（有 URL 的可跳转项，排除快捷入口） */
export function leafMenus(menus: MenuItem[]): MenuItem[] {
  return flattenMenus(menus).filter((item) => !!item.url && isMenuVisible(item));
}

/**
 * 查找路径对应的菜单节点（精确或路径后缀匹配）。
 *
 * @param menus 菜单树
 * @param path 当前路径
 * @returns 菜单节点；未命中返回 null
 */
export function findMenuByPath(menus: MenuItem[], path: string): MenuItem | null {
  const target = (path ?? '').toLowerCase().replace(/\/+$/, '');
  if (!target) return null;
  for (const item of flattenMenus(menus ?? [])) {
    if (!isMenuVisible(item)) continue;
    const url = (item.url ?? '').toLowerCase().replace(/\/+$/, '');
    if (url && (target === url || target.endsWith(url))) return item;
  }
  return null;
}

/**
 * 将图标名映射为 Arco 图标名（后端多为 FontAwesome 名称）。
 *
 * @param icon 后端图标名
 * @returns Arco 图标名；未识别返回空串
 */
export function resolveMenuIcon(icon?: string): string {
  const name = (icon ?? '').trim().toLowerCase();
  if (!name) return '';
  const map: Record<string, string> = {
    'fa-home': 'icon-home',
    'fa-dashboard': 'icon-dashboard',
    'fa-user': 'icon-user',
    'fa-users': 'icon-user-group',
    'fa-cog': 'icon-settings',
    'fa-cogs': 'icon-settings',
    'fa-gear': 'icon-settings',
    'fa-gears': 'icon-settings',
    'fa-table': 'icon-list',
    'fa-list': 'icon-list',
    'fa-file': 'icon-file',
    'fa-folder': 'icon-folder',
    'fa-chart': 'icon-bar-chart',
    'fa-bar-chart': 'icon-bar-chart',
    'fa-line-chart': 'icon-line-chart',
    'fa-calendar': 'icon-calendar',
    'fa-clock': 'icon-clock-circle',
    'fa-book': 'icon-book',
    'fa-shield': 'icon-safe',
    'fa-lock': 'icon-lock',
    'fa-globe': 'icon-globe',
    'fa-sitemap': 'icon-mind-mapping',
    'fa-database': 'icon-storage',
    'fa-envelope': 'icon-email',
    'fa-bell': 'icon-notification',
    'fa-cube': 'icon-apps',
    'fa-apps': 'icon-apps',
  };
  return map[name] ?? '';
}
