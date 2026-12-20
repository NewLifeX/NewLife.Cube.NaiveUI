import { closeAllTabs, closeOtherTabs, closeTab, type TabItem } from '@newlifex/cube';

/** 页签右键菜单动作 */
export type TabMenuAction = 'refresh' | 'close' | 'closeOthers' | 'closeAll';

/** 页签右键菜单各项是否可用 */
export interface TabMenuState {
  /** 刷新当前 */
  refresh: boolean;
  /** 关闭当前 */
  close: boolean;
  /** 关闭其他 */
  closeOthers: boolean;
  /** 关闭全部 */
  closeAll: boolean;
}

/** 执行页签菜单动作后的状态变化 */
export interface TabActionPlan {
  /** 动作完成后的标签列表 */
  tabs: TabItem[];
  /** 动作完成后的激活标签 */
  activeTabId: string;
  /** 需要切换到的目标标签（原地动作不设置） */
  navigateTo?: string;
  /** 是否需要重建当前路由视图 */
  refresh?: boolean;
}

/**
 * 计算页签右键菜单各项是否可用。
 *
 * 动作始终作用于目标标签：固定标签不能单独关闭，但仍可关闭其他或全部。
 * 当前共享包的测试版尚未导出此函数，先在皮肤内实现，升级后可直接收敛。
 *
 * @param tabs 当前标签列表
 * @param id 目标标签 id
 * @returns 各项可用状态；目标不存在时全部不可用
 */
export function getTabMenuState(tabs: TabItem[], id: string): TabMenuState {
  const list = tabs ?? [];
  const target = list.find((item) => item.id === id);
  if (!target) return { refresh: false, close: false, closeOthers: false, closeAll: false };

  return {
    refresh: true,
    close: target.closable,
    closeOthers: list.some((item) => item.closable && item.id !== id),
    closeAll: list.some((item) => item.closable),
  };
}

/**
 * 计算执行页签菜单动作后的标签、激活项与导航目标。
 *
 * @param tabs 当前标签列表
 * @param activeTabId 当前激活标签 id
 * @param id 目标标签 id
 * @param action 菜单动作
 * @returns 状态变化计划；目标不存在、动作被禁用或固定标签不可关闭时返回 null
 */
export function planTabAction(
  tabs: TabItem[],
  activeTabId: string,
  id: string,
  action: TabMenuAction,
): TabActionPlan | null {
  const list = tabs ?? [];
  const target = list.find((item) => item.id === id);
  const state = getTabMenuState(list, id);
  if (!target || !state[action]) return null;

  if (action === 'refresh') {
    return {
      tabs: list,
      activeTabId: id,
      navigateTo: activeTabId === id ? undefined : target.fullPath,
      refresh: true,
    };
  }

  if (action === 'close') {
    const wasActive = activeTabId === id;
    const result = closeTab(list, id, activeTabId);
    const nextId = wasActive ? (result.nextActiveId ?? result.tabs[0]?.id ?? '') : activeTabId;
    const next = result.tabs.find((item) => item.id === nextId);
    return {
      tabs: result.tabs,
      activeTabId: nextId,
      navigateTo: wasActive ? (next?.fullPath ?? '/home') : undefined,
    };
  }

  if (action === 'closeOthers') {
    return {
      tabs: closeOtherTabs(list, id),
      activeTabId: id,
      navigateTo: activeTabId === id ? undefined : target.fullPath,
    };
  }

  const remaining = closeAllTabs(list);
  const next = remaining.find((item) => !item.closable) ?? remaining[0];
  return {
    tabs: remaining,
    activeTabId: next?.id ?? '',
    navigateTo: next?.fullPath ?? '/home',
  };
}
