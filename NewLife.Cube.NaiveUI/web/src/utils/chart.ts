/**
 * 图表数据与离线中国地图（SPA-30r）。
 *
 * 列表页挂载时探测 `{prefix}/charts`：没有数据就不显示图表入口，避免每个列表多一个空按钮。
 * 图表含 `series.type=map` 时，省份名先归一成简称再与离线 GeoJSON 对齐。
 * 地图数据随仓库发布（静态资产），不引用任何在线地图服务。
 */
import { toProvinceShortName, CHINA_MAP_NAME } from './chinaMap';

/** 图表系列的最小结构，只关心类型与数据 */
interface ChartSeriesLike {
  /** 系列类型 */
  type?: string;
  /** 系列名称 */
  name?: string;
  /** 省份（或地区）数据：`{ name, value }` */
  data?: unknown;
  [key: string]: unknown;
}

/** ECharts option 的最小结构 */
export interface ChartOptionLike {
  /** 系列列表 */
  series?: unknown;
  [key: string]: unknown;
}

/** 一个地图省份数据项 */
export interface MapProvinceItem {
  /** 省份名（全称或简称） */
  name: string;
  /** 指标值 */
  value?: unknown;
  [key: string]: unknown;
}

/** 后端 `/charts` 的单条返回体：ECharts option 本身，或 `{ option }` 包装 */
export type ChartItem = ChartOptionLike & { option?: ChartOptionLike };

/**
 * 取出单条图表实际可渲染的 option。
 *
 * @param item 后端返回的图表项
 * @returns ECharts option
 */
export function chartOptionOf(item: unknown): ChartOptionLike {
  const record = (item ?? {}) as ChartItem;
  if (record.option && typeof record.option === 'object') return record.option;
  return record;
}

/**
 * 图表列表是否有内容。
 *
 * 后端可能返回 `null` / 空数组 / 只有空对象的数组，这些都应视为「无图表」。
 *
 * @param charts 后端 `/charts` 返回体
 * @returns 是否有可渲染的图表
 */
export function hasChartData(charts: unknown): boolean {
  if (!Array.isArray(charts)) return false;
  return charts.some((item) => {
    if (!item || typeof item !== 'object') return false;
    const option = chartOptionOf(item);
    const series = option.series;
    // 有系列即视为有图表；`{ series: [] }` 或空对象按无数据处理
    if (Array.isArray(series)) return series.length > 0;
    return Object.keys(option).length > 0;
  });
}

/**
 * 是否包含地图系列。
 *
 * @param item 图表项
 * @returns 是否为地图图表
 */
export function isMapChart(item: unknown): boolean {
  const series = chartOptionOf(item).series;
  if (!Array.isArray(series)) return false;
  return series.some((one) => (one as ChartSeriesLike | null)?.type === 'map');
}

/**
 * 取出所有地图系列的省份名称（已归一为简称）。
 *
 * @param item 图表项
 * @returns 省份简称列表；非地图图表返回空数组
 */
export function mapProvinceNames(item: unknown): string[] {
  const series = chartOptionOf(item).series;
  if (!Array.isArray(series)) return [];
  const names: string[] = [];
  for (const one of series) {
    const entry = one as ChartSeriesLike | null;
    if (entry?.type !== 'map' || !Array.isArray(entry.data)) continue;
    for (const row of entry.data as MapProvinceItem[]) {
      const name = toProvinceShortName(String(row?.name ?? ''));
      if (name) names.push(name);
    }
  }
  return names;
}

/**
 * 省份名归一，让地图系列与离线 GeoJSON 对上。
 *
 * 地区库给的是「北京市」「内蒙古自治区」，GeoJSON 用「北京」「内蒙古」；
 * 不归一的话地图上不会有任何区域被着色。只改名，其余配置（visualMap 等）原样保留。
 *
 * @param item 图表项
 * @returns 归一后的 ECharts option；非地图图表原样返回
 */
export function normalizeMapOption(item: unknown): ChartOptionLike {
  const option = chartOptionOf(item);
  const series = option.series;
  if (!Array.isArray(series)) return option;

  const next = series.map((one) => {
    const entry = one as ChartSeriesLike | null;
    if (!entry || entry.type !== 'map') return one;
    const data = Array.isArray(entry.data)
      ? (entry.data as Array<Record<string, unknown>>).map((row) => ({
          ...row,
          name: toProvinceShortName(String(row?.name ?? '')),
        }))
      : entry.data;
    return { ...entry, data };
  });
  return { ...option, series: next };
}

/**
 * 地图初始缩放倍数。
 *
 * 只有少数省份有数据时，全国视图会让它们看起来像几个小点；
 * 有数据省份不超过 3 个时放大视图，超过则保持全国视图。
 *
 * @param provinceCount 有数据的省份数量
 * @returns 视觉缩放倍数
 */
export function initialMapZoom(provinceCount: number): number {
  if (!Number.isFinite(provinceCount) || provinceCount <= 0) return 1;
  return provinceCount <= 3 ? 1.6 : 1;
}

/**
 * 离线地图 GeoJSON 地址。
 *
 * 资产随仓库发布在 `public/geo/china.json`，运行时只按相对路径加载，不请求任何在线地图服务。
 *
 * @param base 发布根路径（Vite 的 BASE_URL）
 * @returns 可直接 fetch 的 GeoJSON 地址
 */
export function chinaMapAssetUrl(base = '/'): string {
  const normal = (base ?? '/').replace(/\/+$/, '');
  return `${normal}/geo/china.json`;
}

/** 已注册标记：同一会话只解析一次 GeoJSON，避免重复注册告警 */
let registered = false;

/**
 * 标记地图是否已注册。
 *
 * @param value 是否已注册
 */
export function setChinaMapRegistered(value: boolean): void {
  registered = value;
}

/**
 * 地图是否已注册。
 *
 * @returns 是否已注册
 */
export function isChinaMapRegistered(): boolean {
  return registered;
}

/**
 * 判断本次重绘是否需要重新渲染全部图表。
 *
 * 地图就绪只影响含 map 的图表；非地图图表（bar/pie）已经渲染过，
 * 如果跟着一起 dispose 重建，`chartList` 在重建前被清空时会留下空白，
 * 因此只有「首次注册地图完成」才允许整组重建。
 *
 * @param before 注册前是否已就绪
 * @param after 注册后是否已就绪
 * @returns 是否需要重绘全部图表
 */
export function shouldRebuildCharts(before: boolean, after: boolean): boolean {
  return !before && after;
}

/**
 * 图表轮询间隔（毫秒）。0 或负数表示不轮询。
 *
 * 列表图表由后端按当前数据即时计算，行数会变；定时作业等页面没有实时推送，
 * 只能靠低频轮询保持「有数据才显示图表入口」的判断正确。
 *
 * @param configured 显式配置的间隔（元数据可覆盖）
 * @returns 生效的轮询间隔
 */
export function chartPollInterval(configured?: number | null): number {
  if (typeof configured === 'number' && Number.isFinite(configured)) return Math.max(0, Math.round(configured));
  return 60_000;
}

/**
 * 静态资源根路径（默认 `/`）。
 *
 * 页面可能部署在子路径下，离线地图走 Vite 的 `BASE_URL`，
 * 避免把 `/geo/china.json` 写死成站点根。
 *
 * @returns 去掉结尾斜杠的根路径
 */
export function staticBaseUrl(): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return base.replace(/\/+$/, '');
}

/**
 * 给地图系列注入离线 GeoJSON 的坐标范围。
 *
 * 后端 `charts` 只给 `series.type=map` + 数据，不带 `geo`；城市散点用
 * `coordinateSystem: 'geo'` 定位时必须有 `geo` 组件，否则散点无处安放。
 * 这里在缺少 geo 时补一个绑定同一份 GeoJSON 的 `geo` 配置，并在只声明了
 * map 系列的情况下把 `series.map` 补成注册名。
 *
 * @param option 原始 ECharts option
 * @param mapName 地图注册名
 * @returns 补齐 geo 后的 option；非地图图表原样返回
 */
export function withMapGeo(option: ChartOptionLike, mapName: string = CHINA_MAP_NAME): ChartOptionLike {
  const series = option?.series;
  if (!Array.isArray(series)) return option;
  const mapSeries = series.filter((one) => (one as ChartSeriesLike | null)?.type === 'map') as ChartSeriesLike[];
  if (!mapSeries.length) return option;

  const next = series.map((one) => {
    const entry = one as ChartSeriesLike | null;
    if (!entry || entry.type !== 'map') return one;
    return entry.map ? one : { ...entry, map: mapName };
  });

  // 已有 geo 组件时不动，避免覆盖后端/使用方自定义的布局
  const geo = (option as { geo?: unknown }).geo;
  const result: ChartOptionLike = { ...option, series: next };
  if (geo === undefined || geo === null) result.geo = { map: mapName, roam: true, label: { show: false } };
  return result;
}

/**
 * 地图就绪后的图表重建步骤。
 *
 * 地图注册完成后必须重绘，但只能重建「实例」、不能清空 `chartList`：
 * `chartList` 是模板里图表容器的数据源，一旦清空，同一弹窗里的 bar/pie/map 会一起消失，
 * 重新 setOption 时又只剩地图。这里把顺序固化成可测的步骤序列。
 *
 * @param dispose 释放旧实例
 * @param recreate 按现有 `chartList` 重建实例
 */
export async function rebuildChartInstances(dispose: () => void, recreate: () => Promise<void> | void): Promise<void> {
  dispose();
  await recreate();
}
