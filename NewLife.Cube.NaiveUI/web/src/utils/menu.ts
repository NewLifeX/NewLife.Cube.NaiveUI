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

/** 菜单树节点补充搜索开关（/Cube/MenuTree 已下发 searchable，共享包类型暂未声明） */
export type MenuItemWithSearchable = MenuItem & { searchable?: boolean };

/**
 * 是否参与菜单搜索：只有显式 `searchable=false` 才排除，未标记（含隐藏菜单）沿用既有行为。
 *
 * 该开关只影响搜索结果；页头菜单匹配、面包屑与路由仍使用完整菜单树。
 */
export function isMenuSearchable(item: MenuItem): boolean {
  return (item as MenuItemWithSearchable).searchable !== false;
}

/**
 * 按关键字过滤菜单树，保留命中节点的祖先链。
 *
 * 支持名称、拼音全拼（pinYin）与首字母（initials），并剔除 visible=false 的节点；
 * 目录命中时保留完整（可见）子树。显式 searchable=false 的节点不会被搜索命中，
 * 也不会随命中目录的子树出现在结果中，命中状态同样不会穿过它带回其下的子项
 * （子项需自身命中，此时它仅作为祖先容器保留）。
 * 关键字为空时是普通菜单渲染，searchable 不生效。
 *
 * @param menus 菜单树
 * @param keyword 关键字（空则原样返回可见节点）
 * @returns 过滤后的菜单树
 */
export function filterMenus(menus: MenuItem[], keyword: string): MenuItem[] {
  const source = menus ?? [];
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text && flattenMenus(source).every(isMenuVisible)) return source;

  const walk = (items: MenuItem[], inHitSubtree: boolean): MenuItem[] => {
    const result: MenuItem[] = [];
    for (const item of items) {
      if (!isMenuVisible(item)) continue;
      const searchable = !text || isMenuSearchable(item);
      const hit = !!text && searchable && (inHitSubtree || menuSearchText(item).includes(text));
      // 目录命中时保留完整（可见）子树，避免结果藏在折叠分组里；
      // 命中状态不能穿过 searchable=false 的节点（其 hit 恒为 false），其下的可搜索子项需自身命中
      const nextChildren = item.children?.length ? walk(item.children as MenuItem[], hit) : [];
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
  return walk(source, false);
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

/** 菜单树节点补充备注字段（/Cube/MenuTree 已下发 Remark，共享包类型暂未声明） */
export type MenuItemWithRemark = MenuItem & { remark?: string };

/** 列表页头数据：左侧当前菜单名，右侧菜单备注 */
export interface ListPageHeaderInfo {
  /** 当前菜单显示名；未命中为空串 */
  title: string;
  /** 当前菜单备注；无备注为空串 */
  remark: string;
}

/**
 * 解析列表页头：左显示当前菜单名，右显示 MenuTree 下发的菜单备注。
 *
 * 先在所有候选路径中查精确匹配，再按 `findMenuByPath` 的旧规则做后缀兜底；
 * 后缀阶段优先选择最长匹配 URL，避免较短可见路径抢占更具体的隐藏菜单；同长度/同 URL 时可见菜单优先。
 * 隐藏菜单参与匹配，保证只能从业务入口进入的页面仍有标题；候选路径按顺序查找，便于固定路由优先使用实体路径。
 * 显示名先 trim 再回退 name，备注同样 trim。
 *
 * @param menus 后端菜单树
 * @param path 候选路径或候选路径数组，按顺序匹配
 * @returns 页头标题与备注；未命中时两者均为空串，由界面决定隐藏
 */
export function resolveListPageHeader(menus: MenuItem[], path: string | string[]): ListPageHeaderInfo {
  const normalize = (value?: string) => (value ?? '').toLowerCase().replace(/\/+$/, '');
  const candidates = (Array.isArray(path) ? path : [path])
    .map((item) => normalize(item))
    .filter((item, index, list) => !!item && list.indexOf(item) === index);
  const items = flattenMenus(menus ?? []).filter((item) => !isQuickEntry(item));
  // 同 URL 时可见菜单优先；隐藏菜单只作为精确路径或后缀兜底
  const groups = [items.filter((item) => item.visible !== false), items.filter((item) => item.visible === false)];

  const toHeader = (item: MenuItemWithRemark): ListPageHeaderInfo => ({
    title: (item.displayName ?? '').trim() || (item.name ?? '').trim(),
    remark: (item.remark ?? '').trim(),
  });
  const findExact = (list: MenuItem[], target: string): MenuItemWithRemark | null => {
    for (const item of list) {
      if (normalize(item.url) === target) return item as MenuItemWithRemark;
    }
    return null;
  };

  // 精确匹配：按候选路径顺序，同 URL 可见菜单优先
  for (const candidate of candidates) {
    for (const group of groups) {
      const item = findExact(group, candidate);
      if (!item) continue;
      const header = toHeader(item);
      if (header.title || header.remark) return header;
    }
  }

  // 后缀兜底：选择最长匹配 URL；同长度/同 URL 时可见菜单优先，其次候选路径与菜单顺序
  const suffixMatches: { item: MenuItemWithRemark; url: string; candidateIndex: number; order: number; visible: boolean }[] = [];
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const candidate = candidates[candidateIndex];
    for (let order = 0; order < items.length; order++) {
      const item = items[order] as MenuItemWithRemark;
      const url = normalize(item.url);
      if (url && candidate.endsWith(url)) {
        suffixMatches.push({ item, url, candidateIndex, order, visible: item.visible !== false });
      }
    }
  }
  suffixMatches.sort(
    (a, b) =>
      b.url.length - a.url.length ||
      Number(b.visible) - Number(a.visible) ||
      a.candidateIndex - b.candidateIndex ||
      a.order - b.order,
  );
  for (const match of suffixMatches) {
    const header = toHeader(match.item);
    if (header.title || header.remark) return header;
  }
  return { title: '', remark: '' };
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
