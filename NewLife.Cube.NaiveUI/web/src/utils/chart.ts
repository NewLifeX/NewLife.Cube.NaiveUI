/**
 * 图表数据与离线中国地图（SPA-30r）。
 *
 * 列表页挂载时探测 `{prefix}/charts`：没有数据就不显示图表入口，避免每个列表多一个空按钮。
 * 图表含 `series.type=map` 时，省份名先归一成简称再与离线 GeoJSON 对齐。
 * 地图数据随仓库发布（静态资产），不引用任何在线地图服务。
 */
import { toProvinceShortName } from './chinaMap';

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
