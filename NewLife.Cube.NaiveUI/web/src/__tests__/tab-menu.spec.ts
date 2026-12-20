import { describe, expect, it } from 'vitest';
import type { TabItem } from '@newlifex/cube';
import { getTabMenuState, planTabAction } from '@/utils/tabMenu';

const home: TabItem = { id: '/home', path: '/home', fullPath: '/home', title: '首页', closable: false };
const user: TabItem = { id: '/Admin/User', path: '/Admin/User', fullPath: '/Admin/User', title: '用户', closable: true };
const dept: TabItem = {
  id: '/Admin/Department',
  path: '/Admin/Department',
  fullPath: '/Admin/Department',
  title: '部门',
  closable: true,
};

describe('页签菜单可用状态', () => {
  it('固定首页可刷新与关闭其他，但不可关闭当前', () => {
    expect(getTabMenuState([home, user, dept], home.id)).toEqual({
      refresh: true,
      close: false,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('仅剩固定首页时关闭类动作全部禁用', () => {
    expect(getTabMenuState([home], home.id)).toEqual({
      refresh: true,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });

  it('普通标签无其他可关闭标签时禁用关闭其他', () => {
    expect(getTabMenuState([home, dept], dept.id)).toEqual({
      refresh: true,
      close: true,
      closeOthers: false,
      closeAll: true,
    });
  });

  it('目标不存在时所有动作禁用', () => {
    expect(getTabMenuState([home, dept], '/missing')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });
});

describe('页签菜单动作计划', () => {
  it('刷新非激活标签时先切到目标再重建视图', () => {
    const plan = planTabAction([home, user, dept], dept.id, user.id, 'refresh');
    expect(plan).toEqual({
      tabs: [home, user, dept],
      activeTabId: user.id,
      navigateTo: user.fullPath,
      refresh: true,
    });
  });

  it('刷新激活标签不重新导航', () => {
    const plan = planTabAction([home, user, dept], dept.id, dept.id, 'refresh');
    expect(plan).toEqual({
      tabs: [home, user, dept],
      activeTabId: dept.id,
      refresh: true,
    });
  });

  it('关闭非激活标签保持当前页，不跳转', () => {
    const tabs = [home, user, dept];
    const plan = planTabAction(tabs, dept.id, user.id, 'close');
    expect(plan).toEqual({
      tabs: [home, dept],
      activeTabId: dept.id,
      navigateTo: undefined,
    });
    expect(tabs).toHaveLength(3);
  });

  it('关闭最后一个标签回到前一个并导航', () => {
    const plan = planTabAction([home, user, dept], dept.id, dept.id, 'close');
    expect(plan).toEqual({
      tabs: [home, user],
      activeTabId: user.id,
      navigateTo: user.fullPath,
    });
  });

  it('固定首页不能关闭当前', () => {
    expect(planTabAction([home, user, dept], user.id, home.id, 'close')).toBeNull();
  });

  it('关闭其他保留固定标签与目标，并切换到非激活目标', () => {
    const plan = planTabAction([home, user, dept], dept.id, user.id, 'closeOthers');
    expect(plan).toEqual({
      tabs: [home, user],
      activeTabId: user.id,
      navigateTo: user.fullPath,
    });
  });

  it('对已激活的固定首页关闭其他只保留固定标签', () => {
    const plan = planTabAction([home, user, dept], home.id, home.id, 'closeOthers');
    expect(plan).toEqual({
      tabs: [home],
      activeTabId: home.id,
      navigateTo: undefined,
    });
  });

  it('关闭全部只保留固定标签并回到首页', () => {
    const plan = planTabAction([home, user, dept], dept.id, user.id, 'closeAll');
    expect(plan).toEqual({
      tabs: [home],
      activeTabId: home.id,
      navigateTo: home.fullPath,
    });
  });

  it('无可用关闭目标时不执行动作', () => {
    expect(planTabAction([home], home.id, home.id, 'closeAll')).toBeNull();
    expect(planTabAction([home, dept], dept.id, dept.id, 'closeOthers')).toBeNull();
    expect(planTabAction([home, dept], dept.id, '/missing', 'refresh')).toBeNull();
  });
});
