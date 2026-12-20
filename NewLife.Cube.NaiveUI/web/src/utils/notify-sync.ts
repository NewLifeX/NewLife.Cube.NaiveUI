/**
 * 通知跨标签同步。
 *
 * 优先用 BroadcastChannel 即时通知其它标签；同时写 localStorage 作为降级通道，
 * 同一消息可能从两条通道各到一次，按消息 id 去重。关闭时释放监听与通道。
 */

export type NotifySyncKind = 'changed' | 'notification';

export interface NotifySync {
  publish(kind?: NotifySyncKind): void;
  close(): void;
}

export interface NotifySyncStorage {
  setItem(key: string, value: string): void;
}

export interface NotifySyncTarget {
  addEventListener(type: string, listener: (event: StorageEvent) => void): void;
  removeEventListener(type: string, listener: (event: StorageEvent) => void): void;
}

export interface NotifyBroadcastMessageEvent {
  data: unknown;
}

export interface NotifyBroadcastChannelLike {
  onmessage: ((event: NotifyBroadcastMessageEvent) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
}

export interface NotifyBroadcastChannelCtor {
  new (name: string): NotifyBroadcastChannelLike;
}

export interface NotifySyncDeps {
  BroadcastChannel?: NotifyBroadcastChannelCtor | null;
  storage?: NotifySyncStorage | null;
  target?: NotifySyncTarget | null;
  channelName?: string;
  storageKey?: string;
  createId?: () => string;
  now?: () => number;
}

export const NOTIFY_SYNC_SOURCE = 'cube-naive-notify';
export const NOTIFY_SYNC_CHANNEL = 'cube-naive-notify';
export const NOTIFY_SYNC_STORAGE_KEY = 'cube.naive.notify.sync';

interface NotifySyncMessage {
  source: typeof NOTIFY_SYNC_SOURCE;
  id: string;
  kind: NotifySyncKind;
  at: number;
}

function isSyncKind(value: unknown): value is NotifySyncKind {
  return value === 'changed' || value === 'notification';
}

function parseMessage(raw: unknown): NotifySyncMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = value.id;
  const kind = value.kind;
  if (value.source !== NOTIFY_SYNC_SOURCE || typeof id !== 'string' || !isSyncKind(kind)) return null;
  return { source: NOTIFY_SYNC_SOURCE, id, kind, at: Number(value.at) || 0 };
}

function defaultStorage(): NotifySyncStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function defaultTarget(): NotifySyncTarget | null {
  return typeof window === 'undefined' ? null : (window as unknown as NotifySyncTarget);
}

function defaultBroadcastChannel(): NotifyBroadcastChannelCtor | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  return BroadcastChannel as unknown as NotifyBroadcastChannelCtor;
}

/**
 * 创建跨标签同步器。
 *
 * @param onMessage 收到其它标签消息时的回调
 * @param deps 可注入依赖（测试用）
 * @returns 发布/关闭控制器
 */
export function createNotifySync(
  onMessage: (kind: NotifySyncKind) => void,
  deps: NotifySyncDeps = {},
): NotifySync {
  const ChannelCtor = deps.BroadcastChannel !== undefined ? deps.BroadcastChannel : defaultBroadcastChannel();
  const storage = deps.storage !== undefined ? deps.storage : defaultStorage();
  const target = deps.target !== undefined ? deps.target : defaultTarget();
  const channelName = deps.channelName ?? NOTIFY_SYNC_CHANNEL;
  const storageKey = deps.storageKey ?? NOTIFY_SYNC_STORAGE_KEY;
  const createId = deps.createId ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const now = deps.now ?? (() => Date.now());
  const seen: string[] = [];
  let channel: NotifyBroadcastChannelLike | null = null;
  let closed = false;

  function receive(raw: unknown) {
    if (closed) return;
    const message = parseMessage(raw);
    if (!message || seen.includes(message.id)) return;
    seen.push(message.id);
    if (seen.length > 100) seen.shift();
    onMessage(message.kind);
  }

  if (ChannelCtor) {
    try {
      channel = new ChannelCtor(channelName);
      channel.onmessage = (event) => receive(event?.data);
    } catch {
      channel = null;
    }
  }

  const onStorage = (event: StorageEvent) => {
    const raw = event.newValue;
    if (event.key !== storageKey || !raw) return;
    try {
      receive(JSON.parse(raw));
    } catch {
      /* 忽略损坏的同步载荷 */
    }
  };
  target?.addEventListener('storage', onStorage);

  return {
    publish(kind: NotifySyncKind = 'changed') {
      if (closed) return;
      const message: NotifySyncMessage = {
        source: NOTIFY_SYNC_SOURCE,
        id: createId(),
        kind: isSyncKind(kind) ? kind : 'changed',
        at: now(),
      };
      // 某些环境可能把本标签的写入回环成事件，记下自己的消息 id 一并去重。
      seen.push(message.id);
      if (seen.length > 100) seen.shift();
      try {
        channel?.postMessage(message);
      } catch {
        /* 通道失效时仍走本地存储 */
      }
      try {
        storage?.setItem(storageKey, JSON.stringify(message));
      } catch {
        /* 无存储权限时忽略 */
      }
    },
    close() {
      if (closed) return;
      closed = true;
      if (channel) {
        try {
          channel.onmessage = null;
          channel.close();
        } catch {
          /* ignore */
        }
        channel = null;
      }
      target?.removeEventListener('storage', onStorage);
    },
  };
}
