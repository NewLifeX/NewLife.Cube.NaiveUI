/** 菜单打开方式：无地址 / 新窗口 / 站外整页跳转 / SPA 路由 */
export type MenuTargetKind = 'none' | 'newWindow' | 'external' | 'route';

/** 菜单目标解析结果 */
export interface MenuTarget {
  /** 打开方式 */
  kind: MenuTargetKind;
  /** 最终地址 */
  url: string;
}

/**
 * 判断是否站外地址（完整 URL 或协议相对地址）。
 *
 * @param url 菜单地址
 * @returns 站外地址返回 true
 */
export function isExternalUrl(url: string): boolean {
  return /^(?:https?:)?\/\//i.test(url ?? '');
}

/**
 * 归一菜单路由地址：兼容历史 `~/`、`/~/` 前缀、缺前导斜杠并保留查询与哈希。
 *
 * @param url 原始菜单地址
 * @returns 以单个 `/` 开头的路由地址
 */
export function normalizeMenuUrl(url: string): string {
  if (!url) return '';
  if (isExternalUrl(url)) return url;
  const match = /^([^?#]*)(.*)$/.exec(url);
  let path = match?.[1] ?? url;
  const suffix = match?.[2] ?? '';
  if (path.startsWith('/~/')) path = path.slice(3);
  else if (path.startsWith('~/')) path = path.slice(2);
  path = path.replace(/^\/+/, '');
  return `/${path}${suffix}`;
}

/**
 * 解析菜单点击后的打开方式。
 *
 * @param url 菜单地址
 * @param newWindow 是否配置为新窗口打开
 * @returns 打开方式与规范化后的地址
 */
export function resolveMenuTarget(url: string, newWindow?: boolean): MenuTarget {
  if (!url) return { kind: 'none', url: '' };
  if (newWindow) return { kind: 'newWindow', url };
  if (isExternalUrl(url)) return { kind: 'external', url };
  return { kind: 'route', url: normalizeMenuUrl(url) };
}
