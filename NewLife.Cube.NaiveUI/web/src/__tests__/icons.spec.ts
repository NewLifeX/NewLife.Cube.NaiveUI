import { describe, expect, it } from 'vitest';
import { iconOptions, resolveIconComponent, resolveMenuIcon } from '@/utils/icons';

describe('图标映射', () => {
  it('icon-* 名称解析为组件', () => {
    expect(resolveIconComponent('icon-home')).toBeTruthy();
    expect(resolveIconComponent('ICON-USER')).toBeTruthy();
  });

  it('FontAwesome 名称映射到 Vicons 图标', () => {
    expect(resolveIconComponent('fa-users')).toBe(resolveIconComponent('icon-user-group'));
    expect(resolveIconComponent('fa-table')).toBe(resolveIconComponent('icon-list'));
  });

  it('未知或空名称返回 undefined', () => {
    expect(resolveIconComponent('fa-unknown')).toBeUndefined();
    expect(resolveIconComponent('')).toBeUndefined();
    expect(resolveIconComponent(undefined)).toBeUndefined();
  });

  it('候选图标都可解析', () => {
    const options = iconOptions();
    expect(options.length).toBeGreaterThan(0);
    for (const name of options) expect(resolveIconComponent(name), name).toBeTruthy();
  });

  it('菜单路径优先映射，缺图标时回退通用图标', () => {
    expect(resolveMenuIcon('/School/Student')).toBe(resolveIconComponent('icon-school'));
    expect(resolveMenuIcon('/Test/TestField')).toBe(resolveIconComponent('icon-construct'));
    expect(resolveMenuIcon('/Unknown/Page')).toBe(resolveIconComponent('icon-document'));
    expect(resolveMenuIcon(undefined, 'fa-users')).toBe(resolveIconComponent('icon-user-group'));
  });
});
