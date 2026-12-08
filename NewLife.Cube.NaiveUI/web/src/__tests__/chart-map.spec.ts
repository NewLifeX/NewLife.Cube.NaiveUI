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
  setChinaMapRegistered,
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
