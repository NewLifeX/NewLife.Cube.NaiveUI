/**
 * 省份简称归一（SPA-30r 地图着色配套）。
 *
 * 地区库的省名是「广东省」「内蒙古自治区」这类全称，离线中国地图 GeoJSON 多用「广东」「内蒙古」简称，
 * 两者对不上时地图不会有颜色，因此数据侧与地图侧都过一遍本函数。
 */

/** 简称 → 全称，既用于识别合法简称，也便于反向查表 */
const PROVINCE_FULL_NAME: Record<string, string> = {
  北京: '北京市',
  天津: '天津市',
  上海: '上海市',
  重庆: '重庆市',
  河北: '河北省',
  山西: '山西省',
  辽宁: '辽宁省',
  吉林: '吉林省',
  黑龙江: '黑龙江省',
  江苏: '江苏省',
  浙江: '浙江省',
  安徽: '安徽省',
  福建: '福建省',
  江西: '江西省',
  山东: '山东省',
  河南: '河南省',
  湖北: '湖北省',
  湖南: '湖南省',
  广东: '广东省',
  海南: '海南省',
  四川: '四川省',
  贵州: '贵州省',
  云南: '云南省',
  陕西: '陕西省',
  甘肃: '甘肃省',
  青海: '青海省',
  台湾: '台湾省',
  内蒙古: '内蒙古自治区',
  广西: '广西壮族自治区',
  西藏: '西藏自治区',
  宁夏: '宁夏回族自治区',
  新疆: '新疆维吾尔自治区',
  香港: '香港特别行政区',
  澳门: '澳门特别行政区',
};

/** 行政区划后缀，按长度从长到短匹配 */
const SUFFIX_PATTERN = /(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u;

/**
 * 把地区名称统一成简称（地图 GeoJSON 用的写法）。
 *
 * @param name 地区名（全称、简称、带后缀均可）
 * @returns 简称；无法识别时原样返回（去空白）
 */
export function toProvinceShortName(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return text;

  // 已是合法简称
  if (PROVINCE_FULL_NAME[text]) return text;

  const short = text.replace(SUFFIX_PATTERN, '');
  if (PROVINCE_FULL_NAME[short]) return short;
  // 「南海诸岛」等地图自带条目没有行政区划后缀，原样返回
  return short || text;
}

/**
 * 把地区名称归一成全称。
 *
 * @param name 地区名（简称或全称）
 * @returns 全称；无法识别时原样返回
 */
export function toProvinceFullName(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return text;
  for (const full of Object.values(PROVINCE_FULL_NAME)) {
    if (text === full) return full;
  }
  return PROVINCE_FULL_NAME[text] ?? PROVINCE_FULL_NAME[toProvinceShortName(text)] ?? text;
}

/** 中国地图在 ECharts 中的注册名 */
export const CHINA_MAP_NAME = 'china';

/** 离线中国地图 GeoJSON 的文件名（随仓库发布的静态资产） */
export const CHINA_MAP_ASSET = 'china.json';
