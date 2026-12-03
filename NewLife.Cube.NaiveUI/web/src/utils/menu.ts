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

/**
 * 按关键字过滤菜单树，保留命中节点的祖先链。
 *
 * @param menus 菜单树
 * @param keyword 关键字（空则原样返回）
 * @returns 过滤后的菜单树
 */
export function filterMenus(menus: MenuItem[], keyword: string): MenuItem[] {
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text) return menus ?? [];
  const walk = (items: MenuItem[]): MenuItem[] => {
    const result: MenuItem[] = [];
    for (const item of items) {
      const hit = `${item.name ?? ''} ${item.displayName ?? ''}`.toLowerCase().includes(text);
      const children = item.children?.length ? walk(item.children as MenuItem[]) : [];
      if (hit || children.length) {
        result.push({ ...item, children: (children.length ? children : hit ? item.children : []) as MenuItem[] });
      }
    }
    return result;
  };
  return walk(menus ?? []);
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

/** 叶子菜单（有 URL 的可跳转项） */
export function leafMenus(menus: MenuItem[]): MenuItem[] {
  return flattenMenus(menus).filter((item) => !!item.url);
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
