import { describe, expect, it } from 'vitest';
import {
  formatRelativeTime,
  normalizeNotification,
  parseCountEvent,
  parseNotificationEvent,
} from '@/utils/notify';

describe('通知数据归一', () => {
  it('兼容 PascalCase 与 camelCase', () => {
    const item = normalizeNotification({
      Id: 10286,
      Title: '容量告警',
      Category: 'Security',
      Read: false,
      CreateTime: '2026-12-04 10:42:17',
    });
    expect(item).toMatchObject({ id: '10286', title: '容量告警', category: 'Security', read: false });
    expect(normalizeNotification({ id: 0 })).toBeNull();
    expect(normalizeNotification(null)).toBeNull();
  });

  it('解析 SSE 事件', () => {
    expect(parseNotificationEvent('{"id":7,"title":"x"}')?.id).toBe('7');
    expect(parseNotificationEvent('not json')).toBeNull();
    expect(parseCountEvent('{"count":7}')).toBe(7);
    expect(parseCountEvent('{"Count":3}')).toBe(3);
    expect(parseCountEvent('oops')).toBeNull();
  });

  it('相对时间输出', () => {
    const now = new Date(2026, 11, 4, 12, 0, 0).getTime();
    expect(formatRelativeTime(now - 30_000, now)).toBe('刚刚');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3 小时前');
  });
});
