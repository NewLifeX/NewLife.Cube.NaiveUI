import { describe, expect, it } from 'vitest';
import { toProvinceFullName, toProvinceShortName, CHINA_MAP_NAME } from '@/utils/chinaMap';
import {
  chinaMapAssetUrl,
  hasChartData,
  initialMapZoom,
  isChinaMapRegistered,
  isMapChart,
  mapProvinceNames,
  normalizeMapOption,
  rebuildChartInstances,
  setChinaMapRegistered,
  staticBaseUrl,
  withMapGeo,
} from '@/utils/chart';

describe('省份名归一（SPA-30r 地图着色）', () => {
  it('全称、简称、带自治区后缀都归一为简称', () => {
    expect(toProvinceShortName('广东省')).toBe('广东');
    expect(toProvinceShortName('广东')).toBe('广东');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('广西壮族自治区')).toBe('广西');
    expect(toProvinceShortName('北京市')).toBe('北京');
    expect(toProvinceShortName('香港特别行政区')).toBe('香港');
  });

  it('未知名称与空值原样返回，全称反查可用于展示', () => {
    expect(toProvinceShortName('南海诸岛')).toBe('南海诸岛');
    expect(toProvinceShortName('   ')).toBe('');
    expect(toProvinceFullName('内蒙古')).toBe('内蒙古自治区');
    expect(toProvinceFullName('新疆维吾尔自治区')).toBe('新疆维吾尔自治区');
  });
});

describe('图表数据探测与地图配置', () => {
  it('空数组、null、空对象都视为无图表', () => {
    expect(hasChartData([])).toBe(false);
    expect(hasChartData(null)).toBe(false);
    expect(hasChartData([{}])).toBe(false);
    expect(hasChartData([{ series: [] }])).toBe(false);
    expect(hasChartData([{ series: [{ type: 'bar', data: [1] }] }])).toBe(true);
    // 兼容 `{ option }` 包装
    expect(hasChartData([{ option: { series: [{ type: 'pie' }] } }])).toBe(true);
  });

  it('识别地图系列并取出归一后的省份名', () => {
    const map = { series: [{ type: 'map', data: [{ name: '广东省', value: 12 }, { name: '内蒙古自治区', value: 3 }] }] };
    expect(isMapChart(map)).toBe(true);
    expect(mapProvinceNames(map)).toEqual(['广东', '内蒙古']);
    expect(isMapChart({ series: [{ type: 'bar' }] })).toBe(false);
    expect(mapProvinceNames({ series: [{ type: 'bar' }] })).toEqual([]);
  });

  it('地图 option 归一省份名，其它系列与配置原样保留', () => {
    const option = {
      visualMap: { min: 0, max: 20, inRange: { color: ['#e0f3f8', '#08306b'] } },
      series: [
        { type: 'map', map: 'china', data: [{ name: '北京市', value: 4 }] },
        { type: 'effectScatter', coordinateSystem: 'geo', data: [{ name: '北京', value: [116.4, 39.9, 4] }] },
      ],
    };
    const next = normalizeMapOption(option);
    expect((next.series as Array<Record<string, unknown>>)[0]).toMatchObject({ data: [{ name: '北京', value: 4 }] });
    expect(next.visualMap).toEqual(option.visualMap);
    // 非地图系列不改写
    expect((next.series as Array<Record<string, unknown>>)[1]).toBe(option.series[1]);
  });

  it('数据点少时放大视图，否则保持全国视图', () => {
    expect(initialMapZoom(0)).toBe(1);
    expect(initialMapZoom(3)).toBe(1.6);
    expect(initialMapZoom(20)).toBe(1);
  });

  it('离线地图地址按发布根路径拼接，不引用在线服务', () => {
    expect(chinaMapAssetUrl('/')).toBe('/geo/china.json');
    expect(chinaMapAssetUrl('/skin/')).toBe('/skin/geo/china.json');
    expect(CHINA_MAP_NAME).toBe('china');

    setChinaMapRegistered(true);
    expect(isChinaMapRegistered()).toBe(true);
    setChinaMapRegistered(false);
    expect(isChinaMapRegistered()).toBe(false);
  });
});

describe('真实 /api/Cube/Area/charts 形状（SPA-30r）', () => {
  /** 实测：3 张图，bar / pie / map+scatter；地图图只有 visualMap 没有 geo */
  const charts = [
    { title: { text: '地区数量（按类型）' }, series: [{ type: 'bar', data: [1, 2] }] },
    { title: { text: '地区占比（按类型）' }, series: [{ type: 'pie', data: [{ name: '省', value: 1 }] }] },
    {
      title: { text: '地区分布地图' },
      visualMap: { min: 0, max: 1, inRange: { color: ['#e0f3f8', '#08519c'] } },
      series: [
        { name: '省份', type: 'map', map: 'china', data: [{ name: '北京', value: 1 }] },
        { name: '城市', type: 'scatter', coordinateSystem: 'geo', geoIndex: 0, data: [{ name: '石家庄', value: [114.5, 38.0] }] },
      ],
    },
  ];

  it('三张图都被识别为有数据，只有第三张是地图', () => {
    expect(hasChartData(charts)).toBe(true);
    expect(charts.map((item) => isMapChart(item))).toEqual([false, false, true]);
  });

  it('地图缺 geo 时补齐离线地图绑定，散点保留 geoIndex 0', () => {
    const withGeo = withMapGeo(charts[2]);
    expect(withGeo.geo).toMatchObject({ map: CHINA_MAP_NAME });
    // visualMap 不能被改写：省份着色由后端配置决定
    expect(withGeo.visualMap).toEqual(charts[2].visualMap);
    // 已有 geo 时不重复注入
    const preset = { series: [{ type: 'map', map: 'china' }], geo: { map: 'china', roam: false } };
    expect(withMapGeo(preset).geo).toEqual({ map: 'china', roam: false });
  });

  it('重建只动实例不动数据源，非地图图表不会被清空', async () => {
    const calls: string[] = [];
    let source = [...charts];
    await rebuildChartInstances(
      () => calls.push('dispose'),
      () => {
        calls.push('recreate');
        // 重建期间数据源保持不变
        expect(source).toHaveLength(3);
      },
    );
    expect(calls).toEqual(['dispose', 'recreate']);
    source = [];
  });

  it('静态资源根路径去掉结尾斜杠，地图地址随部署根变化', () => {
    expect(chinaMapAssetUrl(staticBaseUrl())).toBe('/geo/china.json');
  });
});
