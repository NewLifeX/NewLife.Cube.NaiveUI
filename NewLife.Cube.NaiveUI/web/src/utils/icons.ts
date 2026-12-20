/**
 * 图标映射：后端菜单/字段保存的是 FontAwesome 等图标名，
 * 皮肤内统一映射到 Vicons Ionicons5 组件；无法识别时回退通用图标。
 */
import type { Component } from 'vue';
import {
  AddOutline,
  AlbumsOutline,
  AlertCircleOutline,
  AppsOutline,
  AttachOutline,
  BarChartOutline,
  BookOutline,
  BusinessOutline,
  CalendarOutline,
  CartOutline,
  CashOutline,
  CheckmarkCircleOutline,
  ChevronDownOutline,
  ChevronUpOutline,
  CloseOutline,
  CloudUploadOutline,
  CodeSlashOutline,
  ColorPaletteOutline,
  ConstructOutline,
  ContractOutline,
  CubeOutline,
  DocumentOutline,
  DownloadOutline,
  EllipsisHorizontalOutline,
  ExpandOutline,
  EyeOutline,
  FolderOutline,
  GitNetworkOutline,
  GlobeOutline,
  GridOutline,
  HomeOutline,
  ImageOutline,
  InformationCircleOutline,
  KeyOutline,
  LanguageOutline,
  LayersOutline,
  ListOutline,
  LockClosedOutline,
  LogOutOutline,
  MailOutline,
  MapOutline,
  MenuOutline,
  MoonOutline,
  NotificationsOutline,
  PeopleOutline,
  PersonOutline,
  PieChartOutline,
  PricetagsOutline,
  RefreshOutline,
  RocketOutline,
  SchoolOutline,
  SearchOutline,
  SendOutline,
  ServerOutline,
  SettingsOutline,
  ShieldCheckmarkOutline,
  SpeedometerOutline,
  StatsChartOutline,
  SunnyOutline,
  TerminalOutline,
  TimeOutline,
  TrashOutline,
} from '@vicons/ionicons5';

/** 图标名 → 组件 */
const ICON_MAP: Record<string, Component> = {
  'icon-add': AddOutline,
  'icon-alert': AlertCircleOutline,
  'icon-apps': AppsOutline,
  'icon-attachment': AttachOutline,
  'icon-bar-chart': BarChartOutline,
  'icon-book': BookOutline,
  'icon-business': BusinessOutline,
  'icon-calendar': CalendarOutline,
  'icon-cart': CartOutline,
  'icon-cash': CashOutline,
  'icon-check': CheckmarkCircleOutline,
  'icon-chevron-down': ChevronDownOutline,
  'icon-chevron-up': ChevronUpOutline,
  'icon-close': CloseOutline,
  'icon-code': CodeSlashOutline,
  'icon-color': ColorPaletteOutline,
  'icon-construct': ConstructOutline,
  'icon-contract': ContractOutline,
  'icon-cube': CubeOutline,
  'icon-dashboard': SpeedometerOutline,
  'icon-delete': TrashOutline,
  'icon-document': DocumentOutline,
  'icon-download': DownloadOutline,
  'icon-ellipsis': EllipsisHorizontalOutline,
  'icon-expand': ExpandOutline,
  'icon-export': DownloadOutline,
  'icon-eye': EyeOutline,
  'icon-file': DocumentOutline,
  'icon-folder': FolderOutline,
  'icon-globe': GlobeOutline,
  'icon-grid': GridOutline,
  'icon-home': HomeOutline,
  'icon-image': ImageOutline,
  'icon-info': InformationCircleOutline,
  'icon-key': KeyOutline,
  'icon-language': LanguageOutline,
  'icon-layers': LayersOutline,
  'icon-line-chart': StatsChartOutline,
  'icon-list': ListOutline,
  'icon-lock': LockClosedOutline,
  'icon-logout': LogOutOutline,
  'icon-mail': MailOutline,
  'icon-map': MapOutline,
  'icon-menu': MenuOutline,
  'icon-mind-mapping': GitNetworkOutline,
  'icon-moon': MoonOutline,
  'icon-notification': NotificationsOutline,
  'icon-pie-chart': PieChartOutline,
  'icon-pricetags': PricetagsOutline,
  'icon-refresh': RefreshOutline,
  'icon-rocket': RocketOutline,
  'icon-school': SchoolOutline,
  'icon-search': SearchOutline,
  'icon-send': SendOutline,
  'icon-settings': SettingsOutline,
  'icon-shield': ShieldCheckmarkOutline,
  'icon-storage': ServerOutline,
  'icon-sun': SunnyOutline,
  'icon-terminal': TerminalOutline,
  'icon-time': TimeOutline,
  'icon-upload': CloudUploadOutline,
  'icon-user': PersonOutline,
  'icon-user-group': PeopleOutline,
};

/** FontAwesome → 统一图标名（与 utils/menu.resolveMenuIcon 保持同一张表） */
const FA_MAP: Record<string, string> = {
  'fa-home': 'icon-home',
  'fa-dashboard': 'icon-dashboard',
  'fa-tachometer': 'icon-dashboard',
  'fa-user': 'icon-user',
  'fa-users': 'icon-user-group',
  'fa-cog': 'icon-settings',
  'fa-cogs': 'icon-settings',
  'fa-gear': 'icon-settings',
  'fa-gears': 'icon-settings',
  'fa-table': 'icon-list',
  'fa-list': 'icon-list',
  'fa-file': 'icon-file',
  'fa-file-text': 'icon-document',
  'fa-folder': 'icon-folder',
  'fa-chart': 'icon-bar-chart',
  'fa-bar-chart': 'icon-bar-chart',
  'fa-line-chart': 'icon-line-chart',
  'fa-pie-chart': 'icon-pie-chart',
  'fa-calendar': 'icon-calendar',
  'fa-clock': 'icon-time',
  'fa-book': 'icon-book',
  'fa-shield': 'icon-shield',
  'fa-lock': 'icon-lock',
  'fa-globe': 'icon-globe',
  'fa-sitemap': 'icon-mind-mapping',
  'fa-database': 'icon-storage',
  'fa-server': 'icon-storage',
  'fa-envelope': 'icon-mail',
  'fa-bell': 'icon-notification',
  'fa-cube': 'icon-apps',
  'fa-apps': 'icon-apps',
  'fa-shopping-cart': 'icon-cart',
  'fa-money': 'icon-cash',
  'fa-key': 'icon-key',
  'fa-image': 'icon-image',
};

/**
 * Element Plus 图标名 → 统一图标名
 *
 * 后端菜单表里存的是 Element Plus 名字（User / UserFilled / CirclePlus / DataBoard…），
 * 不映射的话整棵菜单都会落到兜底图标，侧栏看起来全是同一个图标。
 */
const EP_MAP: Record<string, string> = {
  monitor: 'icon-dashboard',
  user: 'icon-user',
  userfilled: 'icon-user-group',
  circleplus: 'icon-add',
  operation: 'icon-list',
  menu: 'icon-menu',
  timer: 'icon-time',
  tools: 'icon-settings',
  files: 'icon-folder',
  databoard: 'icon-storage',
  star: 'icon-pricetags',
  setting: 'icon-settings',
  homefilled: 'icon-home',
  odometer: 'icon-cube',
  dataline: 'icon-line-chart',
  document: 'icon-document',
  clock: 'icon-time',
  lock: 'icon-lock',
  key: 'icon-key',
  bell: 'icon-notification',
  picture: 'icon-image',
  map: 'icon-map',
  school: 'icon-school',
};

/**
 * 路径语义 → 统一图标名
 *
 * 后端不同菜单可能复用同一个 icon 名（例如 Department 与 PrincipalAgent 都是 UserFilled），
 * 只按 icon 名映射会让兄弟菜单撞图标，因此先按路径语义定图标，识别不了再回退 icon 名。
 */
const PATH_MAP: Array<[string, string]> = [
  ['/test/testfield', 'icon-construct'],
  ['/school/abc', 'icon-terminal'],
  ['/school/class', 'icon-book'],
  ['/school/student', 'icon-school'],
  ['/school/testconfig', 'icon-settings'],
  ['/admin/user', 'icon-user'],
  ['/admin/department', 'icon-business'],
  ['/admin/role', 'icon-shield'],
  ['/admin/menu', 'icon-menu'],
  ['/admin/parameter', 'icon-settings'],
  ['/admin/accessrule', 'icon-key'],
  ['/admin/core', 'icon-settings'],
  ['/admin/log', 'icon-document'],
  ['/admin/lov', 'icon-list'],
  ['/admin/file', 'icon-folder'],
  ['/admin/db', 'icon-storage'],
  ['/admin/xcode', 'icon-code'],
  ['/admin/tenant', 'icon-business'],
  ['/admin/online', 'icon-user-group'],
  ['/admin/star', 'icon-pricetags'],
  ['/admin/index', 'icon-home'],
  ['/cube/area', 'icon-map'],
  ['/cube/app', 'icon-apps'],
  ['/cube/attachment', 'icon-attachment'],
  ['/cube/cronjob', 'icon-time'],
  ['/cube/principalagent', 'icon-mind-mapping'],
  ['/cube/widget', 'icon-grid'],
  ['/cube/model', 'icon-code'],
  ['/notify', 'icon-notification'],
];

/** 图标选择器候选（名称即保存值） */
export const ICON_OPTIONS: string[] = [
  'icon-home',
  'icon-dashboard',
  'icon-apps',
  'icon-user',
  'icon-user-group',
  'icon-settings',
  'icon-list',
  'icon-file',
  'icon-document',
  'icon-folder',
  'icon-bar-chart',
  'icon-line-chart',
  'icon-pie-chart',
  'icon-calendar',
  'icon-time',
  'icon-book',
  'icon-shield',
  'icon-lock',
  'icon-globe',
  'icon-mind-mapping',
  'icon-storage',
  'icon-mail',
  'icon-notification',
  'icon-cube',
  'icon-key',
  'icon-image',
  'icon-cart',
  'icon-cash',
];

/**
 * 解析图标名对应的组件。
 *
 * @param name 保存的图标名（icon-* / fa-* / Element Plus 名）
 * @returns 组件；未识别返回 undefined
 */
export function resolveIconComponent(name?: string | null): Component | undefined {
  const text = (name ?? '').trim().toLowerCase();
  if (!text) return undefined;
  const mapped = FA_MAP[text] ?? EP_MAP[text] ?? text;
  return ICON_MAP[mapped];
}

/**
 * 解析菜单图标：路径语义优先，其次后端 icon 名
 *
 * @param path 菜单地址（如 /Admin/User）
 * @param icon 后端下发的 icon 名（如 User）
 * @returns 图标组件；后端未配置图标且路径未命中时回退通用文档图标
 */
export function resolveMenuIcon(path?: string | null, icon?: string | null): Component {
  const url = (path ?? '').toLowerCase();
  for (const [prefix, name] of PATH_MAP) {
    if (url.startsWith(prefix)) return ICON_MAP[name];
  }
  return resolveIconComponent(icon) ?? ICON_MAP['icon-document'];
}

/** 候选图标列表（用于图标选择器） */
export function iconOptions(): string[] {
  return ICON_OPTIONS;
}
