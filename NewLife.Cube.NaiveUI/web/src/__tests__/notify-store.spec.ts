import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const { fakeNotifyApi, fakeStream, syncState, events } = vi.hoisted(() => {
  const fakeNotifyApi = {
    count: async (): Promise<number> => 0,
    recent: async (_size?: number): Promise<any[]> => [],
    read: async (_payload: any): Promise<void> => {},
    readAll: async (): Promise<number> => 0,
    handle: async (_payload: any): Promise<void> => {},
    remove: async (_id: any): Promise<void> => {},
  };
  const fakeStream = {
    onNotification: null as null | ((item: any) => void),
    onCount: null as null | ((count: number) => void),
    onStatus: null as null | ((status: any) => void),
    started: false,
    stopped: false,
    reconnects: 0,
  };
  const syncState = {
    onMessage: null as null | ((kind: string) => void),
    published: [] as string[],
    closed: 0,
  };
  const events: Array<{ type: string; detail?: any }> = [];
  return { fakeNotifyApi, fakeStream, syncState, events };
});

vi.mock('@/utils/notify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/notify')>();
  return {
    ...actual,
    notifyApi: fakeNotifyApi,
    createNotifyStream: (handlers: {
      onNotification?: (item: any) => void;
      onCount?: (count: number) => void;
      onStatus?: (status: any) => void;
    }) => {
      fakeStream.onNotification = handlers.onNotification ?? null;
      fakeStream.onCount = handlers.onCount ?? null;
      fakeStream.onStatus = handlers.onStatus ?? null;
      return {
        start() {
          fakeStream.started = true;
        },
        stop() {
          fakeStream.stopped = true;
        },
        reconnect() {
          fakeStream.reconnects += 1;
        },
        status() {
          return 'idle';
        },
        lastId() {
          return null;
        },
      };
    },
  };
});

vi.mock('@/utils/notify-sync', () => ({
  createNotifySync: (onMessage: (kind: string) => void) => {
    syncState.onMessage = onMessage;
    return {
      publish(kind = 'changed') {
        syncState.published.push(kind);
      },
      close() {
        syncState.closed += 1;
        syncState.onMessage = null;
      },
    };
  },
}));

import { useNotifyStore } from '@/stores/notify';
import type { NotificationItem } from '@/utils/notify';

function item(patch: Partial<NotificationItem> = {}): NotificationItem {
  return { id: '1', bizId: 'biz-1', shared: false, title: '标题', content: '内容', read: false, handled: false, ...patch };
}

async function flushAsync() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

class FakeCustomEvent {
  type: string;
  detail: unknown;
  constructor(type: string, init?: { detail?: unknown }) {
    this.type = type;
    this.detail = init?.detail;
  }
}

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(async (): Promise<NotificationPermission> => 'granted');
  static instances: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  title: string;
  options: NotificationOptions;
  constructor(title: string, options?: NotificationOptions) {
    this.title = title;
    this.options = options ?? {};
    FakeNotification.instances.push(this);
  }
}

let visibilityListeners: Array<() => void> = [];
let visibilityState: DocumentVisibilityState = 'visible';
let store: ReturnType<typeof useNotifyStore> | null = null;

beforeEach(() => {
  setActivePinia(createPinia());
  store = null;
  visibilityListeners = [];
  visibilityState = 'visible';
  events.length = 0;
  syncState.onMessage = null;
  syncState.published = [];
  syncState.closed = 0;
  fakeStream.onNotification = null;
  fakeStream.onCount = null;
  fakeStream.onStatus = null;
  fakeStream.started = false;
  fakeStream.stopped = false;
  fakeStream.reconnects = 0;
  fakeNotifyApi.count = vi.fn(async () => 0);
  fakeNotifyApi.recent = vi.fn(async () => [] as NotificationItem[]);
  fakeNotifyApi.read = vi.fn(async () => {});
  fakeNotifyApi.readAll = vi.fn(async () => 0);
  fakeNotifyApi.handle = vi.fn(async () => {});
  fakeNotifyApi.remove = vi.fn(async () => {});
  FakeNotification.permission = 'granted';
  FakeNotification.requestPermission = vi.fn(async (): Promise<NotificationPermission> => 'granted');
  FakeNotification.instances = [];
  const windowStub = {
    dispatchEvent: (event: { type: string; detail?: unknown }) => {
      events.push({ type: event.type, detail: event.detail });
      return true;
    },
    focus: vi.fn(),
    open: vi.fn(),
    location: { assign: vi.fn() },
  };
  const documentStub = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'visibilitychange') visibilityListeners.push(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'visibilitychange') visibilityListeners = visibilityListeners.filter((entry) => entry !== listener);
    }),
  };
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('CustomEvent', FakeCustomEvent);
  vi.stubGlobal('Notification', FakeNotification);
});

afterEach(() => {
  store?.stop();
  store = null;
  vi.unstubAllGlobals();
});

describe('通知 Store 同步与实时', () => {
  it('初始化加载计数，启用跨标签与可见性刷新，停止时释放监听', async () => {
    fakeNotifyApi.count = vi.fn(async () => 3);
    fakeNotifyApi.recent = vi.fn(async () => [item({ id: '10' })]);
    const s = useNotifyStore();
    store = s;

    await s.init();
    expect(s.initialized).toBe(true);
    expect(s.unread).toBe(3);
    expect(s.recent.map((entry) => entry.id)).toEqual(['10']);
    expect(fakeStream.started).toBe(true);
    expect(syncState.onMessage).toBeTypeOf('function');
    expect(visibilityListeners).toHaveLength(1);

    // 其它标签变更通知：重新拉未读数与最近消息，并通知通知中心刷新。
    fakeNotifyApi.count = vi.fn(async () => 1);
    fakeNotifyApi.recent = vi.fn(async () => [] as NotificationItem[]);
    syncState.onMessage?.('changed');
    await flushAsync();
    expect(s.unread).toBe(1);
    expect(s.recent).toEqual([]);
    expect(fakeNotifyApi.recent).toHaveBeenCalledWith(10);
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);

    // 页面隐藏不刷新；回到可见立即刷新。
    visibilityState = 'hidden';
    fakeNotifyApi.count = vi.fn(async () => 9);
    visibilityListeners[0]();
    await flushAsync();
    expect(s.unread).toBe(1);

    visibilityState = 'visible';
    fakeNotifyApi.count = vi.fn(async () => 2);
    visibilityListeners[0]();
    await flushAsync();
    expect(s.unread).toBe(2);
    expect(fakeNotifyApi.count).toHaveBeenCalled();

    s.stop();
    expect(fakeStream.stopped).toBe(true);
    expect(syncState.closed).toBe(1);
    expect(visibilityListeners).toHaveLength(0);
    expect(s.initialized).toBe(false);
  });

  it('SSE 未读数变化时刷新最近消息并同步页面', async () => {
    fakeNotifyApi.count = vi.fn(async () => 2);
    fakeNotifyApi.recent = vi.fn(async () => [item({ id: '61' })]);
    const s = useNotifyStore();
    store = s;
    await s.init();

    fakeNotifyApi.recent = vi.fn(async () => [] as NotificationItem[]);
    fakeStream.onCount?.(1);
    expect(s.unread).toBe(1);
    await flushAsync();
    expect(fakeNotifyApi.recent).toHaveBeenCalledWith(10);
    expect(s.recent).toEqual([]);
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);
  });
});

describe('通知 Store 已读/处理/删除', () => {
  it('标记已读按 BizId 联动同组并回读未读数，同时向其它标签广播', async () => {
    const s = useNotifyStore();
    store = s;
    s.startSync();
    s.unread = 2;
    const target = item({ id: '21', bizId: 'team-1', shared: true });
    s.recent = [
      target,
      item({ id: '22', bizId: 'team-1', shared: true }),
      item({ id: '23', bizId: 'team-2' }),
    ];
    fakeNotifyApi.read = vi.fn(async () => {});
    fakeNotifyApi.count = vi.fn(async () => 0);

    await s.markRead(target);

    expect(fakeNotifyApi.read).toHaveBeenCalledWith({ id: '21', bizId: 'team-1', channel: 'InApp' });
    expect(s.recent.find((entry) => entry.id === '21')?.read).toBe(true);
    expect(s.recent.find((entry) => entry.id === '22')?.read).toBe(true);
    expect(s.recent.find((entry) => entry.id === '23')?.read).toBe(false);
    expect(s.unread).toBe(0);
    expect(syncState.published).toContain('changed');
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);
  });

  it('标记已读失败时不改本地状态、不回读计数', async () => {
    const s = useNotifyStore();
    store = s;
    s.unread = 1;
    const target = item({ id: '24', bizId: 'team-3' });
    s.recent = [target];
    fakeNotifyApi.read = vi.fn(async () => {
      throw new Error('network');
    });
    fakeNotifyApi.count = vi.fn(async () => 0);

    await expect(s.markRead(target)).rejects.toThrow('network');
    expect(s.recent[0].read).toBe(false);
    expect(s.unread).toBe(1);
    expect(fakeNotifyApi.count).not.toHaveBeenCalled();
    expect(syncState.published).toEqual([]);
  });

  it('全部已读遵守共享消息保护，未读数回读服务端', async () => {
    const s = useNotifyStore();
    store = s;
    s.startSync();
    s.unread = 3;
    s.recent = [
      item({ id: '31', bizId: 'personal-1' }),
      item({ id: '32', bizId: 'team-9', shared: true }),
      item({ id: '33', bizId: 'personal-2', read: true }),
    ];
    fakeNotifyApi.readAll = vi.fn(async () => 1);
    fakeNotifyApi.count = vi.fn(async () => 1);

    const count = await s.markAllRead();

    expect(count).toBe(1);
    expect(fakeNotifyApi.readAll).toHaveBeenCalledTimes(1);
    expect(s.recent.find((entry) => entry.id === '31')?.read).toBe(true);
    expect(s.recent.find((entry) => entry.id === '32')?.read).toBe(false);
    expect(s.recent.find((entry) => entry.id === '32')?.handled).toBe(false);
    expect(s.unread).toBe(1);
    expect(syncState.published).toContain('changed');
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);
  });

  it('处理通知联动同组为已读已处理，连点与已处理不重复请求', async () => {
    const s = useNotifyStore();
    store = s;
    s.startSync();
    s.unread = 2;
    const target = item({ id: '41', bizId: 'task-1' });
    s.recent = [target, item({ id: '42', bizId: 'task-1' }), item({ id: '43', bizId: 'task-2' })];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fakeNotifyApi.handle = vi.fn(async () => {
      await gate;
    });
    fakeNotifyApi.count = vi.fn(async () => 0);

    const first = s.handle(target, '已处理结果');
    const second = s.handle(target, '重复提交');
    expect(fakeNotifyApi.handle).toHaveBeenCalledTimes(1);
    release();
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(false);

    expect(fakeNotifyApi.handle).toHaveBeenCalledWith({ bizId: 'task-1', result: '已处理结果' });
    expect(s.recent.find((entry) => entry.id === '41')).toMatchObject({ read: true, handled: true });
    expect(s.recent.find((entry) => entry.id === '42')).toMatchObject({ read: true, handled: true });
    expect(s.recent.find((entry) => entry.id === '43')).toMatchObject({ read: false, handled: false });
    expect(s.unread).toBe(0);
    expect(syncState.published).toContain('changed');
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);

    await expect(s.handle(target, '再次处理')).resolves.toBe(false);
    expect(fakeNotifyApi.handle).toHaveBeenCalledTimes(1);
    await expect(s.handle(item({ id: '44', bizId: undefined }), '无业务号')).resolves.toBe(false);
    expect(fakeNotifyApi.handle).toHaveBeenCalledTimes(1);
  });

  it('共享消息普通用户不可删、管理员可删；删除后同步计数并广播', async () => {
    const s = useNotifyStore();
    store = s;
    s.startSync();
    const shared = item({ id: '51', bizId: 'team-5', shared: true });
    const own = item({ id: '52', bizId: 'own-5' });
    s.recent = [shared, own];
    s.unread = 2;
    fakeNotifyApi.count = vi.fn(async () => 1);

    await expect(s.remove(shared, false)).resolves.toBe(false);
    expect(fakeNotifyApi.remove).not.toHaveBeenCalled();
    expect(s.recent).toHaveLength(2);

    await expect(s.remove(own, false)).resolves.toBe(true);
    expect(fakeNotifyApi.remove).toHaveBeenCalledWith('52');
    expect(s.recent.map((entry) => entry.id)).toEqual(['51']);
    expect(s.unread).toBe(1);
    expect(syncState.published).toContain('changed');
    expect(events.some((entry) => entry.type === 'cube:notify-sync')).toBe(true);

    fakeNotifyApi.count = vi.fn(async () => 0);
    await expect(s.remove(shared, true)).resolves.toBe(true);
    expect(fakeNotifyApi.remove).toHaveBeenLastCalledWith('51');
    expect(s.recent).toEqual([]);
    expect(s.unread).toBe(0);
  });
});

describe('通知 Store 实时消息与桌面通知', () => {
  it('实时消息去重不重复累加，仅高优先级且已授权时弹桌面通知', () => {
    const s = useNotifyStore();
    store = s;
    const info = item({ id: '71', bizId: 'biz-info', level: 'Info' });
    s.ingest(info);
    expect(s.unread).toBe(1);
    expect(s.recent.map((entry) => entry.id)).toEqual(['71']);
    expect(FakeNotification.instances).toHaveLength(0);
    expect(events.filter((entry) => entry.type === 'cube:notification')).toHaveLength(1);

    s.ingest({ ...info, read: false });
    expect(s.unread).toBe(1);
    expect(s.recent).toHaveLength(1);
    expect(events.filter((entry) => entry.type === 'cube:notification')).toHaveLength(1);
    expect(FakeNotification.instances).toHaveLength(0);

    s.ingest(item({ id: '72', bizId: 'biz-warn', level: 'Warning', title: '容量告警', content: '磁盘将满' }));
    expect(s.unread).toBe(2);
    expect(FakeNotification.instances).toHaveLength(1);
    expect(FakeNotification.instances[0].title).toBe('容量告警');
    expect(FakeNotification.instances[0].options).toMatchObject({ body: '磁盘将满', tag: 'biz-warn', requireInteraction: false });

    s.ingest(item({ id: '73', bizId: 'biz-urgent', level: 'Urgent', title: '紧急', content: '需立即处理' }));
    expect(s.unread).toBe(3);
    expect(FakeNotification.instances).toHaveLength(2);
    expect(FakeNotification.instances[1].options).toMatchObject({ tag: 'biz-urgent', requireInteraction: true });

    FakeNotification.permission = 'denied';
    s.ingest(item({ id: '74', bizId: 'biz-error', level: 'Error', title: '错误', content: '同步失败' }));
    expect(s.unread).toBe(4);
    expect(FakeNotification.instances).toHaveLength(2);
  });

  it('重复消息保留本地已读/已处理状态', () => {
    const s = useNotifyStore();
    store = s;
    s.ingest(item({ id: '81', bizId: 'biz-81' }));
    const current = s.recent[0];
    current.read = true;
    current.handled = true;
    s.ingest(item({ id: '81', bizId: 'biz-81', read: false, handled: false }));
    expect(s.recent[0]).toMatchObject({ id: '81', read: true, handled: true });
    expect(s.unread).toBe(1);
  });

  it('申请桌面通知权限只在默认状态触发', async () => {
    const s = useNotifyStore();
    store = s;
    FakeNotification.permission = 'default';
    await s.requestDesktopPermission();
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);

    FakeNotification.permission = 'granted';
    await s.requestDesktopPermission();
    FakeNotification.permission = 'denied';
    await s.requestDesktopPermission();
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  });
});
