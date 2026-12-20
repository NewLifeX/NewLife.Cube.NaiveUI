import { describe, expect, it, vi } from 'vitest';
import {
  createNotifySync,
  NOTIFY_SYNC_CHANNEL,
  NOTIFY_SYNC_SOURCE,
  NOTIFY_SYNC_STORAGE_KEY,
  type NotifyBroadcastChannelLike,
  type NotifySyncKind,
  type NotifySyncTarget,
} from '@/utils/notify-sync';

class FakeBroadcastChannel implements NotifyBroadcastChannelLike {
  static instances: FakeBroadcastChannel[] = [];

  static reset() {
    FakeBroadcastChannel.instances = [];
  }

  name: string;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  posted: unknown[] = [];
  closed = false;

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(message: unknown) {
    this.posted.push(message);
  }

  close() {
    this.closed = true;
  }

  deliver(data: unknown) {
    this.onmessage?.({ data });
  }
}

class FakeTarget implements NotifySyncTarget {
  private listeners = new Map<string, Array<(event: StorageEvent) => void>>();

  addEventListener(type: string, listener: (event: StorageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: (event: StorageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(type, list.filter((entry) => entry !== listener));
  }

  emitStorage(init: Partial<StorageEvent>) {
    for (const listener of [...(this.listeners.get('storage') ?? [])]) listener(init as StorageEvent);
  }

  count(type = 'storage') {
    return this.listeners.get(type)?.length ?? 0;
  }
}

function createStorage() {
  const data = new Map<string, string>();
  const setItem = vi.fn((key: string, value: string) => {
    data.set(key, value);
  });
  return { data, setItem };
}

describe('通知跨标签同步', () => {
  it('发布同时走 BroadcastChannel 与 storage，并忽略重复或非法消息', () => {
    FakeBroadcastChannel.reset();
    const target = new FakeTarget();
    const storage = createStorage();
    const kinds: NotifySyncKind[] = [];
    let seq = 0;
    const sync = createNotifySync((kind) => kinds.push(kind), {
      BroadcastChannel: FakeBroadcastChannel,
      storage,
      target,
      createId: () => `id-${++seq}`,
      now: () => 123,
    });

    sync.publish('notification');
    expect(FakeBroadcastChannel.instances).toHaveLength(1);
    const channel = FakeBroadcastChannel.instances[0];
    expect(channel.name).toBe(NOTIFY_SYNC_CHANNEL);
    const posted = channel.posted[0] as Record<string, unknown>;
    expect(posted).toEqual({ source: NOTIFY_SYNC_SOURCE, id: 'id-1', kind: 'notification', at: 123 });
    expect(JSON.parse(storage.data.get(NOTIFY_SYNC_STORAGE_KEY)!)).toEqual(posted);
    expect(storage.setItem).toHaveBeenCalledTimes(1);

    sync.publish();
    expect((channel.posted[1] as Record<string, unknown>).kind).toBe('changed');

    channel.deliver({ ...posted, id: 'remote-1' });
    expect(kinds).toEqual(['notification']);

    // 同一消息经 storage 再到达一次，按 id 去重。
    target.emitStorage({ key: NOTIFY_SYNC_STORAGE_KEY, newValue: JSON.stringify({ ...posted, id: 'remote-1' }) });
    expect(kinds).toEqual(['notification']);

    target.emitStorage({
      key: NOTIFY_SYNC_STORAGE_KEY,
      newValue: JSON.stringify({ source: NOTIFY_SYNC_SOURCE, id: 'remote-2', kind: 'changed', at: 456 }),
    });
    expect(kinds).toEqual(['notification', 'changed']);

    channel.deliver({ source: 'other', id: 'bad-1', kind: 'changed' });
    channel.deliver({ source: NOTIFY_SYNC_SOURCE, id: 'bad-2', kind: 'unknown' });
    target.emitStorage({ key: 'other-key', newValue: JSON.stringify({ source: NOTIFY_SYNC_SOURCE, id: 'bad-3', kind: 'changed' }) });
    target.emitStorage({ key: NOTIFY_SYNC_STORAGE_KEY, newValue: '{bad-json' });
    target.emitStorage({ key: NOTIFY_SYNC_STORAGE_KEY, newValue: null });
    expect(kinds).toEqual(['notification', 'changed']);

    sync.close();
    expect(channel.closed).toBe(true);
    expect(channel.onmessage).toBeNull();
    expect(target.count()).toBe(0);
    const writesBeforeClose = storage.setItem.mock.calls.length;
    sync.publish('changed');
    expect(storage.setItem).toHaveBeenCalledTimes(writesBeforeClose);
    sync.close();
  });

  it('没有 BroadcastChannel 时由 storage 事件完成跨标签通知', () => {
    const target = new FakeTarget();
    const storage = createStorage();
    const kinds: NotifySyncKind[] = [];
    let seq = 0;
    const sync = createNotifySync((kind) => kinds.push(kind), {
      BroadcastChannel: null,
      storage,
      target,
      createId: () => `storage-${++seq}`,
    });

    sync.publish('changed');
    const message = JSON.parse(storage.data.get(NOTIFY_SYNC_STORAGE_KEY)!) as Record<string, unknown>;
    expect(message).toMatchObject({ source: NOTIFY_SYNC_SOURCE, id: 'storage-1', kind: 'changed' });

    target.emitStorage({ key: NOTIFY_SYNC_STORAGE_KEY, newValue: JSON.stringify(message) });
    expect(kinds).toEqual([]);

    target.emitStorage({
      key: NOTIFY_SYNC_STORAGE_KEY,
      newValue: JSON.stringify({ ...message, id: 'other-tab-1' }),
    });
    expect(kinds).toEqual(['changed']);
    sync.close();
  });

  it('没有可用通道和存储时安全降级为空操作', () => {
    const sync = createNotifySync(() => {}, { BroadcastChannel: null, storage: null, target: null });
    expect(() => sync.publish('changed')).not.toThrow();
    expect(() => sync.close()).not.toThrow();
  });
});
