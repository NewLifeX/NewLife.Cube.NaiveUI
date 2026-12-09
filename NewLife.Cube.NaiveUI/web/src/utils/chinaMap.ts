/**
 * 离线中国地图的常量（SPA-30r）。
 *
 * 省份名归一已上收到 `@newlifex/cube`，各皮肤同一份口径；本文件只保留 NaiveUI 宿主相关的
 * 资产名与注册名常量。`toProvinceFullName` 是历史调用名，等价于共享包的 normalizeProvinceName。
 */
import { normalizeProvinceName } from '@newlifex/cube';

export { CHINA_MAP_NAME, PROVINCE_FULL_NAMES, toProvinceShortName, normalizeProvinceName } from '@newlifex/cube';

/** 离线中国地图 GeoJSON 的文件名（随仓库发布的静态资产） */
export const CHINA_MAP_ASSET = 'china.json';

/**
 * 把地区名称归一成全称。
 *
 * @param name 地区名（简称或全称）
 * @returns 全称；无法识别时原样返回
 */
export function toProvinceFullName(name: string): string {
  return normalizeProvinceName(name);
}
