import { describe, expect, it, vi } from 'vitest';
import type { NotificationItem } from '@/utils/notify';
import {
  applyNotificationHandled,
  applyNotificationRead,
  applyPersonalReadAll,
  buildDesktopNotification,
  canDeleteNotification,
  isSameNotificationGroup,
  normalizeDeviceToken,
  openNotificationLink,
  resolveNotificationLink,
  runWithDeviceToken,
  togglePreferenceChannel,
} from '@/utils/notify-behavior';

function item(patch: Partial<NotificationItem> = {}): NotificationItem {
  return { id: '1', bizId: 'biz-1', shared: false, title: '标题', content: '内容', read: false, handled: false, ...patch };
}

describe('同组联动与共享保护', () => {
  it('同编号或同非空 BizId 视为同组', () => {
    expect(isSameNotificationGroup(item({ id: '1' }), item({ id: '1', bizId: 'other' }))).toBe(true);
    expect(isSameNotificationGroup(item({ id: '1', bizId: 'team' }), item({ id: '2', bizId: 'team' }))).toBe(true);
    expect(isSameNotificationGroup(item({ id: '1', bizId: 'a' }), item({ id: '2', bizId: 'b' }))).toBe(false);
    expect(isSameNotificationGroup(item({ id: '1', bizId: '' }), item({ id: '2', bizId: '' }))).toBe(false);
    expect(isSameNotificationGroup(item({ id: '1', bizId: undefined }), item({ id: '2', bizId: undefined }))).toBe(false);
  });

  it('标记已读按 BizId 联动同组，未读才更新渠道', () => {
    const target = item({ id: '1', bizId: 'team-1' });
    const alreadyRead = item({ id: '3', bizId: 'team-1', read: true, readChannel: 'Mail' });
    const other = item({ id: '4', bizId: 'team-2' });
    const result = applyNotificationRead([target, item({ id: '2', bizId: 'team-1' }), alreadyRead, other], target);
    expect(result[0]).toMatchObject({ id: '1', read: true, readChannel: 'InApp' });
    expect(result[1]).toMatchObject({ id: '2', read: true, readChannel: 'InApp' });
    expect(result[2]).toMatchObject({ id: '3', read: true, readChannel: 'Mail' });
    expect(result[3]).toMatchObject({ id: '4', read: false });
    expect(target.read).toBe(false);
  });

  it('没有 BizId 时按记录编号与 target 联动', () => {
    const target = item({ id: '9', bizId: undefined });
    const result = applyNotificationRead([target, item({ id: '10', bizId: undefined })], target);
    expect(result.map((entry) => entry.read)).toEqual([true, false]);
  });

  it('处理通知按 BizId 联动为已读且已处理，不影响其它组', () => {
    const target = item({ id: '1', bizId: 'task-1' });
    const before = item({ id: '2', bizId: 'task-1' });
    const other = item({ id: '3', bizId: 'task-2' });
    const result = applyNotificationHandled([target, before, other], target);
    expect(result[0]).toMatchObject({ id: '1', read: true, handled: true });
    expect(result[1]).toMatchObject({ id: '2', read: true, handled: true });
    expect(result[2]).toMatchObject({ id: '3', read: false, handled: false });
    expect(before.read).toBe(false);
  });

  it('全部已读只标个人消息，共享消息保持未读未处理', () => {
    const personal = item({ id: '1', read: false });
    const shared = item({ id: '2', shared: true, read: false });
    const readOne = item({ id: '3', read: true, readChannel: 'Mail' });
    const result = applyPersonalReadAll([personal, shared, readOne]);
    expect(result[0]).toMatchObject({ read: true, readChannel: 'Batch' });
    expect(result[1]).toMatchObject({ read: false, handled: false });
    expect(result[2]).toBe(readOne);
    expect(shared.read).toBe(false);
  });

  it('共享消息只有管理员可删，个人消息普通用户可删', () => {
    expect(canDeleteNotification({ shared: true }, false)).toBe(false);
    expect(canDeleteNotification({ shared: true }, true)).toBe(true);
    expect(canDeleteNotification({ shared: false }, false)).toBe(true);
    expect(canDeleteNotification({ shared: false }, true)).toBe(true);
    expect(canDeleteNotification({ shared: undefined }, false)).toBe(true);
  });
});

describe('偏好切换与设备令牌', () => {
  it('渠道切换返回新数组且不重复', () => {
    const original = ['InApp'];
    const added = togglePreferenceChannel(original, 'Mail', true);
    expect(added).toEqual(['InApp', 'Mail']);
    expect(original).toEqual(['InApp']);
    expect(togglePreferenceChannel(added, 'Mail', true)).toEqual(['InApp', 'Mail']);
    expect(togglePreferenceChannel(added, 'InApp', false)).toEqual(['Mail']);
    expect(togglePreferenceChannel(added, 'Sms', false)).toEqual(['InApp', 'Mail']);
  });

  it('令牌去空白；空令牌不发请求并回调提示', async () => {
    expect(normalizeDeviceToken('  token-1  ')).toBe('token-1');
    expect(normalizeDeviceToken('   ')).toBe('');
    expect(normalizeDeviceToken(null)).toBe('');

    const action = vi.fn(async (_token: string) => {});
    const onMissing = vi.fn();
    await expect(runWithDeviceToken('   ', action, onMissing)).resolves.toBe(false);
    expect(onMissing).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
  });

  it('显式非空令牌去空白后传入注册或注销；动作异常向上抛出', async () => {
    const registered: string[] = [];
    await expect(
      runWithDeviceToken('  explicit-token  ', async (token) => {
        registered.push(token);
      }),
    ).resolves.toBe(true);
    expect(registered).toEqual(['explicit-token']);

    const unregistered: string[] = [];
    await expect(
      runWithDeviceToken('existing-token', async (token) => {
        unregistered.push(token);
      }),
    ).resolves.toBe(true);
    expect(unregistered).toEqual(['existing-token']);

    const failed = runWithDeviceToken('token', async () => {
      throw new Error('network');
    });
    await expect(failed).rejects.toThrow('network');
  });
});

describe('通知链接跳转', () => {
  it('站外仅接受 http(s)，站内仅接受单斜杠绝对路径', () => {
    expect(resolveNotificationLink('https://example.com/a?x=1')).toEqual({ kind: 'external', href: 'https://example.com/a?x=1' });
    expect(resolveNotificationLink('HTTP://example.com/a')).toEqual({ kind: 'external', href: 'HTTP://example.com/a' });
    expect(resolveNotificationLink(' /Admin/User?Id=1 ')).toEqual({ kind: 'internal', href: '/Admin/User?Id=1' });
    expect(resolveNotificationLink('//example.com/a')).toBeNull();
    expect(resolveNotificationLink('javascript:alert(1)')).toBeNull();
    expect(resolveNotificationLink('mailto:test@example.com')).toBeNull();
    expect(resolveNotificationLink('/\\example.com')).toBeNull();
    expect(resolveNotificationLink('relative/path')).toBeNull();
    expect(resolveNotificationLink('https://')).toBeNull();
    expect(resolveNotificationLink('https://example.com/a b')).toBeNull();
    expect(resolveNotificationLink('')).toBeNull();
    expect(resolveNotificationLink(undefined)).toBeNull();
  });

  it('按解析结果分别走站内跳转或站外打开，不安全链接不触发', () => {
    const navigate = vi.fn();
    const openExternal = vi.fn();
    const actions = { navigate, openExternal };

    expect(openNotificationLink('/notify?id=1', actions)).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/notify?id=1');
    expect(openExternal).not.toHaveBeenCalled();

    expect(openNotificationLink('https://example.com/docs', actions)).toBe(true);
    expect(openExternal).toHaveBeenCalledWith('https://example.com/docs');

    expect(openNotificationLink('javascript:alert(1)', actions)).toBe(false);
    expect(openNotificationLink('', actions)).toBe(false);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledTimes(1);
  });
});

describe('高优先级桌面通知载荷', () => {
  it('普通/成功级别不弹桌面通知', () => {
    expect(buildDesktopNotification(item({ level: 'Info' }))).toBeNull();
    expect(buildDesktopNotification(item({ level: 'Success' }))).toBeNull();
    expect(buildDesktopNotification(item({ level: undefined }))).toBeNull();
  });

  it('Warning/Error/Urgent 生成桌面通知，仅 Urgent 要求常驻', () => {
    expect(buildDesktopNotification(item({ id: '1', bizId: 'biz-w', level: 'Warning', title: '容量告警', content: '磁盘将满' }))).toEqual({
      title: '容量告警',
      body: '磁盘将满',
      tag: 'biz-w',
      requireInteraction: false,
    });
    expect(buildDesktopNotification(item({ id: '2', bizId: 'biz-e', level: 'error', title: '', content: '同步失败' }))).toEqual({
      title: '同步失败',
      body: '同步失败',
      tag: 'biz-e',
      requireInteraction: false,
    });
    const urgent = buildDesktopNotification(item({ id: '3', bizId: undefined, level: 'URGENT', title: '紧急', content: '立即处理' }));
    expect(urgent).toEqual({ title: '紧急', body: '立即处理', tag: '3', requireInteraction: true });
  });

  it('没有标题与内容时不弹桌面通知', () => {
    expect(buildDesktopNotification(item({ level: 'Error', title: '   ', content: '' }))).toBeNull();
  });
});
