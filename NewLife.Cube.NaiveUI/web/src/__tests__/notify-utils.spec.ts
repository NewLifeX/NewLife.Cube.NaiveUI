import { describe, expect, it, vi } from 'vitest';
import {
  compareNotifyIds,
  createNotifyStream,
  formatRelativeTime,
  isNewerNotifyId,
  normalizeNotification,
  normalizeNotifyCursor,
  parseCountEvent,
  parseNotificationEvent,
  type NotificationItem,
  type NotifyStreamDeps,
  type NotifyStreamStatus,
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

function item(id: string, patch: Partial<NotificationItem> = {}): NotificationItem {
  return { id, title: `消息 ${id}`, read: false, ...patch };
}

async function flushAsync() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

class FakeEventSource {
  static instances: FakeEventSource[] = [];

  static reset() {
    FakeEventSource.instances = [];
  }

  url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(event: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, data: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data } as MessageEvent);
  }

  open() {
    this.onopen?.();
  }

  fail() {
    this.onerror?.();
  }
}

function createScheduler() {
  let nextTimer = 0;
  let nextInterval = 0;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const intervals = new Map<number, { fn: () => void; ms: number }>();
  const deps: Pick<NotifyStreamDeps, 'setTimer' | 'clearTimer' | 'setInterval' | 'clearInterval'> = {
    setTimer: (fn, ms) => {
      const id = ++nextTimer;
      timers.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (timer) => {
      timers.delete(timer as unknown as number);
    },
    setInterval: (fn, ms) => {
      const id = ++nextInterval;
      intervals.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof setInterval>;
    },
    clearInterval: (timer) => {
      intervals.delete(timer as unknown as number);
    },
  };
  return {
    deps,
    timers,
    intervals,
    runTimers() {
      const pending = [...timers.values()];
      timers.clear();
      for (const timer of pending) timer.fn();
    },
    runIntervals() {
      for (const interval of [...intervals.values()]) interval.fn();
    },
  };
}

describe('通知游标', () => {
  it('雪花编号按十进制字符串比较，前导零不影响大小', () => {
    expect(compareNotifyIds('9007199254740993', '9007199254740992')).toBe(1);
    expect(compareNotifyIds('9007199254740992', '9007199254740993')).toBe(-1);
    expect(compareNotifyIds('10', '9')).toBe(1);
    expect(compareNotifyIds('0010', '10')).toBe(0);
    expect(compareNotifyIds('same', 'same')).toBe(0);
    expect(isNewerNotifyId('11', '9')).toBe(true);
    expect(isNewerNotifyId('9', '9')).toBe(false);
    expect(isNewerNotifyId('9', null)).toBe(true);
    expect(normalizeNotifyCursor(null)).toBe('0');
    expect(normalizeNotifyCursor(' 000 ')).toBe('0');
    expect(normalizeNotifyCursor('00042')).toBe('42');
  });
});

describe('通知实时流', () => {
  it('连接前先取最新编号作为起点，SSE 只上报更新的消息', async () => {
    FakeEventSource.reset();
    const scheduler = createScheduler();
    const notifications: NotificationItem[] = [];
    const latestId = vi.fn(async () => '9007199254740993');
    const getTicket = vi.fn(async () => 'ticket-1');
    const incremental = vi.fn(async (_lastId: string | number) => [] as NotificationItem[]);
    const stream = createNotifyStream(
      { onNotification: (entry) => notifications.push(entry) },
      {
        ...scheduler.deps,
        createEventSource: (url) => new FakeEventSource(url) as unknown as EventSource,
        getTicket,
        getLatestId: latestId,
        incremental,
      },
    );

    stream.start();
    await flushAsync();

    expect(latestId).toHaveBeenCalledTimes(1);
    expect(getTicket).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.instances).toHaveLength(1);
    const source = FakeEventSource.instances[0];
    const url = new URL(source.url, 'http://localhost');
    expect(url.pathname).toBe('/Notify/Stream');
    expect(url.searchParams.get('lastId')).toBe('9007199254740993');
    expect(url.searchParams.get('ticket')).toBe('ticket-1');
    expect(incremental).not.toHaveBeenCalled();
    expect(stream.lastId()).toBe('9007199254740993');

    source.open();
    expect(stream.status()).toBe('connected');
    source.emit('notification', JSON.stringify(item('9007199254740992')));
    source.emit('notification', JSON.stringify(item('9007199254740994')));
    source.emit('notification', JSON.stringify(item('9007199254740994')));
    expect(notifications.map((entry) => entry.id)).toEqual(['9007199254740994']);
    expect(stream.lastId()).toBe('9007199254740994');

    stream.stop();
    expect(source.closed).toBe(true);
    expect(stream.status()).toBe('closed');
  });

  it('断线后的轮询沿用当前游标，只上报新增并推进游标', async () => {
    FakeEventSource.reset();
    const scheduler = createScheduler();
    const notifications: NotificationItem[] = [];
    const incremental = vi.fn(async (_lastId: string | number) => [
      item('9007199254740992'),
      item('9007199254740995'),
    ]);
    const stream = createNotifyStream(
      { onNotification: (entry) => notifications.push(entry) },
      {
        ...scheduler.deps,
        createEventSource: (url) => new FakeEventSource(url) as unknown as EventSource,
        getTicket: async () => 'ticket-1',
        getLatestId: async () => '9007199254740993',
        incremental,
      },
    );

    stream.start();
    await flushAsync();
    expect(incremental).not.toHaveBeenCalled();

    FakeEventSource.instances[0].fail();
    await flushAsync();
    expect(stream.status()).toBe('reconnecting');
    expect(incremental).toHaveBeenCalledTimes(1);
    expect(incremental).toHaveBeenLastCalledWith('9007199254740993');
    expect(notifications.map((entry) => entry.id)).toEqual(['9007199254740995']);
    expect(stream.lastId()).toBe('9007199254740995');
    expect(scheduler.timers.size).toBe(1);
    expect(scheduler.intervals.size).toBe(1);

    scheduler.runIntervals();
    await flushAsync();
    expect(incremental).toHaveBeenCalledTimes(2);
    expect(incremental).toHaveBeenLastCalledWith('9007199254740995');
    expect(notifications).toHaveLength(1);
    stream.stop();
  });

  it('拿不到最新编号时不连接、不以 0 轮询，退避后重试', async () => {
    FakeEventSource.reset();
    const scheduler = createScheduler();
    let attempts = 0;
    const latestId = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return '501';
    });
    const getTicket = vi.fn(async () => 'ticket-1');
    const incremental = vi.fn(async (_lastId: string | number) => [] as NotificationItem[]);
    const statuses: NotifyStreamStatus[] = [];
    const stream = createNotifyStream(
      { onStatus: (status) => statuses.push(status) },
      {
        ...scheduler.deps,
        createEventSource: (url) => new FakeEventSource(url) as unknown as EventSource,
        getTicket,
        getLatestId: latestId,
        incremental,
      },
    );

    stream.start();
    await flushAsync();
    expect(latestId).toHaveBeenCalledTimes(1);
    expect(getTicket).not.toHaveBeenCalled();
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(incremental).not.toHaveBeenCalled();
    expect(stream.lastId()).toBeNull();
    expect(stream.status()).toBe('reconnecting');
    expect(statuses).toContain('reconnecting');
    expect(scheduler.timers.size).toBe(1);
    expect([...scheduler.timers.values()][0].ms).toBe(3000);

    scheduler.runIntervals();
    await flushAsync();
    expect(incremental).not.toHaveBeenCalled();

    scheduler.runTimers();
    await flushAsync();
    expect(latestId).toHaveBeenCalledTimes(2);
    expect(getTicket).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.instances).toHaveLength(1);
    const url = new URL(FakeEventSource.instances[0].url, 'http://localhost');
    expect(url.searchParams.get('lastId')).toBe('501');
    stream.stop();
  });

  it('账号确实没有历史消息时，已确认的 0 仍可作为游标', async () => {
    FakeEventSource.reset();
    const scheduler = createScheduler();
    const incremental = vi.fn(async (_lastId: string | number) => [] as NotificationItem[]);
    const stream = createNotifyStream(
      {},
      {
        ...scheduler.deps,
        createEventSource: (url) => new FakeEventSource(url) as unknown as EventSource,
        getTicket: async () => 'ticket-1',
        getLatestId: async () => '0',
        incremental,
      },
    );
    stream.start();
    await flushAsync();
    expect(stream.lastId()).toBe('0');
    expect(new URL(FakeEventSource.instances[0].url, 'http://localhost').searchParams.get('lastId')).toBe('0');
    FakeEventSource.instances[0].fail();
    await flushAsync();
    expect(incremental).toHaveBeenCalledWith('0');
    stream.stop();
  });
});
