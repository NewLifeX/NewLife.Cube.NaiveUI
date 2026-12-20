/**
 * 角色权限页的工作区判定与加载序号守卫。
 *
 * 不依赖 Vue、DOM 或网络，便于单测覆盖切角色确认、保存闸门与迟到响应。
 */

/** 切换角色的处理方式：保持原角色 / 直接加载 / 先确认放弃草稿 */
export type RoleSwitchDecision = 'keep' | 'load' | 'confirm';

/**
 * 决定选择新角色时是否需要先确认。
 *
 * @param currentRoleId 当前角色编号
 * @param nextRoleId 新选择的角色编号
 * @param dirty 当前角色是否有未保存改动
 * @returns `keep` 不切换；`load` 直接加载；`confirm` 先确认再切换
 */
export function decideRoleSwitch(currentRoleId: number | null, nextRoleId: number | null, dirty: boolean): RoleSwitchDecision {
  if (nextRoleId === null || nextRoleId === currentRoleId) return 'keep';
  return dirty ? 'confirm' : 'load';
}

/**
 * 当前权限串是否偏离最近一次加载或保存成功的内容。
 *
 * @param currentPayload 当前树生成的权限串
 * @param savedPayload 已保存的权限串基线
 * @returns 两者不同即有未保存改动
 */
export function isRolePermissionDirty(currentPayload: string, savedPayload: string): boolean {
  return currentPayload !== savedPayload;
}

/**
 * 保存权限按钮是否可用：必须有角色、有改动且当前不在保存中。
 *
 * @param roleId 当前角色编号
 * @param dirty 是否有未保存改动
 * @param saving 是否已有保存请求在途
 * @returns 仅在允许发起一次新保存时为 true
 */
export function canSaveRolePermission(roleId: number | null | undefined, dirty: boolean, saving: boolean): boolean {
  return typeof roleId === 'number' && Number.isFinite(roleId) && roleId > 0 && dirty && !saving;
}

/**
 * 权限树加载的请求版本守卫。
 *
 * 每次发起加载或清空树都调用 `begin`；响应回来时同时核对版本和当前角色，
 * 只有仍是最后发出的请求才允许写回树、错误和 loading 状态。
 */
export class RoleTreeLoadGuard {
  private version = 0;
  private roleId: number | null = null;

  /**
   * 开始一次新加载，并让之前所有在途请求失效。
   *
   * @param roleId 本次加载的角色编号
   * @returns 本次请求版本号
   */
  begin(roleId: number | null): number {
    this.roleId = roleId;
    this.version += 1;
    return this.version;
  }

  /** 当前最新请求版本号 */
  get currentVersion(): number {
    return this.version;
  }

  /**
   * 响应是否仍属于当前角色和最新一次加载。
   *
   * @param version 发起请求时拿到的版本号
   * @param selectedRoleId 当前页面选中的角色
   * @returns 可写回状态时为 true
   */
  isCurrent(version: number, selectedRoleId: number | null): boolean {
    return version === this.version && this.roleId === selectedRoleId;
  }
}
