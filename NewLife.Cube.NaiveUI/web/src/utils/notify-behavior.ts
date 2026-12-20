/**
 * 通知交互的纯逻辑工具。
 *
 * 这里只放可以脱离 Vue / DOM 单测的规则：同组联动、共享消息保护、
 * 链接跳转判定、高优先级桌面通知与偏好/设备输入整理。
 */
import type { NotificationItem } from './notify';

/** 是否为同一条或同一业务消息（BizId 非空即视为同组）。 */
export function isSameNotificationGroup(
  a: Pick<NotificationItem, 'id' | 'bizId'>,
  b: Pick<NotificationItem, 'id' | 'bizId'>,
): boolean {
  if (String(a.id) === String(b.id)) return true;
  return !!a.bizId && !!b.bizId && a.bizId === b.bizId;
}

/** 按记录编号或 BizId 把同组未读消息标记为已读；已有已读状态不回退。 */
export function applyNotificationRead(
  items: readonly NotificationItem[],
  target: Pick<NotificationItem, 'id' | 'bizId'>,
  channel = 'InApp',
): NotificationItem[] {
  return items.map((item) => {
    if (!isSameNotificationGroup(item, target) || item.read) return item;
    return { ...item, read: true, readChannel: channel };
  });
}

/** 按记录编号或 BizId 把同组消息标记为已处理，同时视为已读。 */
export function applyNotificationHandled(
  items: readonly NotificationItem[],
  target: Pick<NotificationItem, 'id' | 'bizId'>,
): NotificationItem[] {
  return items.map((item) => {
    if (!isSameNotificationGroup(item, target)) return item;
    if (item.read && item.handled) return item;
    return { ...item, read: true, handled: true };
  });
}

/** 全部已读只作用于个人消息；共享消息必须显式处理或管理员清理。 */
export function applyPersonalReadAll(items: readonly NotificationItem[]): NotificationItem[] {
  return items.map((item) => {
    if (item.shared || item.read) return item;
    return { ...item, read: true, readChannel: 'Batch' };
  });
}

/** 删除按钮/操作的可见性：个人消息可删，共享消息仅管理员可删。 */
export function canDeleteNotification(item: Pick<NotificationItem, 'shared'>, isAdmin: boolean): boolean {
  return isAdmin === true || item.shared !== true;
}

/** 切换偏好渠道，返回新数组，不修改入参。 */
export function togglePreferenceChannel(channels: readonly string[], channel: string, enabled: boolean): string[] {
  if (enabled) return channels.includes(channel) ? [...channels] : [...channels, channel];
  return channels.filter((item) => item !== channel);
}

/** 设备令牌只接受调用方显式填入的非空值，不做自动生成。 */
export function normalizeDeviceToken(raw: string | null | undefined): string {
  return (raw ?? '').trim();
}

/**
 * 用整理后的非空令牌执行注册/注销动作。
 *
 * @param rawToken 输入框里的原始令牌
 * @param action 真正的接口动作，参数为去空白后的显式令牌
 * @param onMissing 令牌为空时的回调
 * @returns 是否执行了动作
 */
export async function runWithDeviceToken(
  rawToken: string | null | undefined,
  action: (token: string) => Promise<void>,
  onMissing?: () => void,
): Promise<boolean> {
  const token = normalizeDeviceToken(rawToken);
  if (!token) {
    onMissing?.();
    return false;
  }
  await action(token);
  return true;
}

/** 可跳转链接：站外仅允许 http(s)，站内仅允许单斜杠开头的绝对路径。 */
export interface NotificationLinkTarget {
  kind: 'internal' | 'external';
  href: string;
}

/**
 * 解析通知链接，拒绝 javascript:、协议相对地址等不安全值。
 *
 * @param link 后端下发的链接
 * @returns 跳转目标；无法安全跳转时返回 null
 */
export function resolveNotificationLink(link?: string | null): NotificationLinkTarget | null {
  const value = (link ?? '').trim();
  if (!value || /[\u0000-\u0020\u007f]/.test(value)) return null;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) {
        return { kind: 'external', href: value };
      }
    } catch {
      /* 无效地址按不可跳转处理 */
    }
    return null;
  }
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) {
    return { kind: 'internal', href: value };
  }
  return null;
}

/** 跳转动作依赖；组件传入 router 与 window.open，测试可注入桩。 */
export interface NotificationLinkActions {
  navigate: (href: string) => void;
  openExternal: (href: string) => void;
}

/** 按解析结果执行站内或站外跳转；不安全链接不跳转并返回 false。 */
export function openNotificationLink(link: string | null | undefined, actions: NotificationLinkActions): boolean {
  const target = resolveNotificationLink(link);
  if (!target) return false;
  if (target.kind === 'external') actions.openExternal(target.href);
  else actions.navigate(target.href);
  return true;
}

/** 高优先级桌面通知载荷。 */
export interface DesktopNotificationPayload {
  title: string;
  body: string;
  tag: string;
  requireInteraction: boolean;
}

/** 仅 Warning / Error / Urgent 触发桌面通知；Urgent 保持常驻直到用户处理。 */
export function buildDesktopNotification(
  item: Pick<NotificationItem, 'id' | 'bizId' | 'title' | 'content' | 'level'>,
): DesktopNotificationPayload | null {
  const level = (item.level ?? '').trim().toLowerCase();
  if (level !== 'warning' && level !== 'error' && level !== 'urgent') return null;
  const title = (item.title ?? '').trim() || (item.content ?? '').trim();
  if (!title) return null;
  return {
    title,
    body: item.content ?? '',
    tag: item.bizId || String(item.id),
    requireInteraction: level === 'urgent',
  };
}
