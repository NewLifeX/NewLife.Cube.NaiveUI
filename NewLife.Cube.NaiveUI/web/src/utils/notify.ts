/**
 * 通知域（F-01 ~ F-04）。
 *
 * 端点全部来自现有 NotifyController：
 * Count / Recent / List / Detail / Read / ReadAll / Handle / Delete /
 * Incremental / StreamTicket / Stream / Preferences / SavePreferences /
 * RegisterDevice / UnregisterDevice。
 *
 * 实时流使用一次性 ticket（EventSource 不能带 Authorization），
 * 断线按 3s → 6s → 12s → 30s 退避重连，并用 Incremental 轮询兜底。
 */
import cubeApi from '@/api';
import { t } from './i18n';

/** 站内信条目 */
export interface NotificationItem {
  id: string;
  bizId?: string;
  shared?: boolean;
  title?: string;
  content?: string;
  category?: string;
  level?: string;
  link?: string;
  read?: boolean;
  readTime?: string;
  readChannel?: string;
  handled?: boolean;
  handledBy?: string;
  handledTime?: string;
  createTime?: string;
  channel?: string;
}

/** 通知偏好（分类 × 渠道） */
export interface NotificationPreference {
  category: string;
  channels: string[];
}

/** 分页结果 */
export interface NotificationPage {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  items: NotificationItem[];
}

/** 分类（后端 Preferences 默认支持的五类） */
export const NOTIFY_CATEGORIES = ['System', 'Business', 'Security', 'Task', 'Marketing'];

/** 渠道 */
export const NOTIFY_CHANNELS = ['InApp', 'Mail', 'Sms', 'AppPush'];

/** 渠道显示名 */
export function channelLabel(channel: string): string {
  switch (channel) {
    case 'InApp':
      return t('notify.inApp');
    case 'Mail':
      return t('notify.mail');
    case 'Sms':
      return t('notify.sms');
    case 'AppPush':
      return t('notify.push');
    default:
      return channel;
  }
}

/** 分类显示名（后端原值回退） */
export function categoryLabel(category?: string): string {
  if (!category) return t('common.all');
  const key = `notify.category.${category}`;
  const text = t(key);
  return text === key ? category : text;
}

/** 级别显示名 */
export function levelLabel(level?: string): string {
  if (!level) return '';
  const key = `notify.level.${level}`;
  const text = t(key);
  return text === key ? level : text;
}

/** 级别 → Naive Tag 类型 */
export function levelTagType(level?: string): 'default' | 'success' | 'warning' | 'error' | 'info' {
  switch ((level ?? '').toLowerCase()) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'error':
    case 'urgent':
      return 'error';
    case 'info':
      return 'info';
    default:
      return 'default';
  }
}

/** 大小写不敏感读取字段 */
function pick<T = unknown>(source: Record<string, unknown> | null | undefined, name: string): T | undefined {
  if (!source) return undefined;
  if (name in source) return source[name] as T;
  const lower = name.toLowerCase();
  for (const key of Object.keys(source)) {
    if (key.toLowerCase() === lower) return source[key] as T;
  }
  return undefined;
}

/** 归一化站内信条目（兼容 PascalCase / camelCase） */
export function normalizeNotification(raw: unknown): NotificationItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const rawId = pick(source, 'Id') ?? pick(source, 'id');
  const id = rawId === null || rawId === undefined || rawId === '' || rawId === 0 || rawId === '0' ? '' : String(rawId);
  if (!id) return null;
  return {
    id,
    bizId: (pick(source, 'BizId') ?? pick(source, 'bizId')) as string | undefined,
    shared: !!pick(source, 'Shared'),
    title: (pick(source, 'Title') ?? pick(source, 'title') ?? '') as string,
    content: (pick(source, 'Content') ?? pick(source, 'content') ?? '') as string,
    category: (pick(source, 'Category') ?? pick(source, 'category')) as string | undefined,
    level: (pick(source, 'Level') ?? pick(source, 'level')) as string | undefined,
    link: (pick(source, 'Link') ?? pick(source, 'link')) as string | undefined,
    read: !!pick(source, 'Read'),
    readTime: (pick(source, 'ReadTime') ?? pick(source, 'readTime')) as string | undefined,
    readChannel: (pick(source, 'ReadChannel') ?? pick(source, 'readChannel')) as string | undefined,
    handled: !!pick(source, 'Handled'),
    handledBy: (pick(source, 'HandledBy') ?? pick(source, 'handledBy')) as string | undefined,
    handledTime: (pick(source, 'HandledTime') ?? pick(source, 'handledTime')) as string | undefined,
    createTime: (pick(source, 'CreateTime') ?? pick(source, 'createTime')) as string | undefined,
  };
}

/** 解析 SSE notification 事件 */
export function parseNotificationEvent(data: string): NotificationItem | null {
  try {
    return normalizeNotification(JSON.parse(data));
  } catch {
    return null;
  }
}

/** 解析 SSE count 事件 */
export function parseCountEvent(data: string): number | null {
  try {
    const json = JSON.parse(data) as Record<string, unknown>;
    const count = Number(pick(json, 'Count') ?? pick(json, 'count'));
    return Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
}

/**
 * 相对时间（今天 / 昨天 / N 分钟前）。
 *
 * @param value 时间字符串或时间戳
 * @param now 当前时间（测试注入）
 * @returns 展示文本
 */
export function formatRelativeTime(value?: string | number | null, now = Date.now()): string {
  if (value === null || value === undefined || value === '') return '';
  const time = typeof value === 'number' ? value : new Date(String(value).replace(' ', 'T')).getTime();
  if (!Number.isFinite(time)) return String(value);
  const diff = Math.max(0, now - time);
  if (diff < 60_000) return t('notify.justNow');
  if (diff < 3_600_000) return t('notify.minutesAgo', Math.floor(diff / 60_000));
  if (diff < 86_400_000) return t('notify.hoursAgo', Math.floor(diff / 3_600_000));

  const date = new Date(time);
  const today = new Date(now);
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (date.toDateString() === yesterday.toDateString()) return t('notify.yesterday');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 通知 API 封装 */
export const notifyApi = {
  async count(): Promise<number> {
    const res = await cubeApi.client.get('/Notify/Count');
    const data = (res as { data?: { data?: { count?: number } } })?.data?.data;
    return Number(data?.count ?? 0) || 0;
  },
  async recent(size = 10): Promise<NotificationItem[]> {
    const res = await cubeApi.client.get('/Notify/Recent', { params: { size } });
    const list = ((res as { data?: { data?: unknown[] } })?.data?.data ?? []) as unknown[];
    return list.map(normalizeNotification).filter((item): item is NotificationItem => !!item);
  },
  async list(params: {
    pageIndex?: number;
    pageSize?: number;
    category?: string;
    read?: boolean;
    start?: string;
    end?: string;
    key?: string;
  }): Promise<NotificationPage> {
    const res = await cubeApi.client.get('/Notify/List', { params });
    const data = ((res as { data?: { data?: Record<string, unknown> } })?.data?.data ?? {}) as Record<string, unknown>;
    const items = ((data.items ?? []) as unknown[]).map(normalizeNotification).filter((item): item is NotificationItem => !!item);
    return {
      pageIndex: Number(data.pageIndex ?? params.pageIndex ?? 1) || 1,
      pageSize: Number(data.pageSize ?? params.pageSize ?? 20) || 20,
      totalCount: Number(data.totalCount ?? 0) || 0,
      items,
    };
  },
  async detail(id: string | number): Promise<NotificationItem | null> {
    const res = await cubeApi.client.get('/Notify/Detail', { params: { id } });
    return normalizeNotification((res as { data?: { data?: unknown } })?.data?.data);
  },
  async read(payload: { id?: string | number; bizId?: string; channel?: string }): Promise<void> {
    await cubeApi.client.post('/Notify/Read', {
      Id: payload.id ?? 0,
      BizId: payload.bizId ?? null,
      Channel: payload.channel ?? 'InApp',
    });
  },
  async readAll(): Promise<number> {
    const res = await cubeApi.client.post('/Notify/ReadAll');
    return Number((res as { data?: { data?: { count?: number } } })?.data?.data?.count ?? 0) || 0;
  },
  async handle(payload: { bizId?: string; result: string }): Promise<void> {
    await cubeApi.client.post('/Notify/Handle', { BizId: payload.bizId, Result: payload.result });
  },
  async remove(id: string | number): Promise<void> {
    await cubeApi.client.post('/Notify/Delete', { Id: id });
  },
  async incremental(lastId: string | number = 0, size = 20): Promise<NotificationItem[]> {
    const res = await cubeApi.client.get('/Notify/Incremental', { params: { lastId, size } });
    const list = ((res as { data?: { data?: unknown[] } })?.data?.data ?? []) as unknown[];
    return list.map(normalizeNotification).filter((item): item is NotificationItem => !!item);
  },
  async streamTicket(): Promise<{ ticket: string; expiresIn: number }> {
    const res = await cubeApi.client.post('/Notify/StreamTicket');
    const data = ((res as { data?: { data?: { ticket?: string; expiresIn?: number } } })?.data?.data ?? {}) as {
      ticket?: string;
      expiresIn?: number;
    };
    return { ticket: data.ticket ?? '', expiresIn: Number(data.expiresIn ?? 60) || 60 };
  },
  async preferences(): Promise<NotificationPreference[]> {
    const res = await cubeApi.client.get('/Notify/Preferences');
    const list = ((res as { data?: { data?: Array<Record<string, unknown>> } })?.data?.data ?? []) as Array<Record<string, unknown>>;
    return list.map((item) => ({
      category: String(pick(item, 'category') ?? ''),
      channels: String(pick(item, 'channels') ?? '')
        .split(',')
        .map((channel) => channel.trim())
        .filter(Boolean),
    }));
  },
  async savePreferences(category: string, channels: string[]): Promise<void> {
    await cubeApi.client.post('/Notify/SavePreferences', { Category: category, Channels: channels.join(',') });
  },
  async registerDevice(token: string, platform: string): Promise<void> {
    await cubeApi.client.post('/Notify/RegisterDevice', { Token: token, Platform: platform });
  },
  async unregisterDevice(token: string): Promise<void> {
    await cubeApi.client.post('/Notify/UnregisterDevice', { Token: token });
  },
};

/** 实时流状态 */
export type NotifyStreamStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed';

/** 实时流回调 */
export interface NotifyStreamHandlers {
  onNotification?: (item: NotificationItem) => void;
  onCount?: (count: number) => void;
  onStatus?: (status: NotifyStreamStatus) => void;
}

export interface NotifyStream {
  start: () => void;
  stop: () => void;
  reconnect: () => void;
  status: () => NotifyStreamStatus;
}

/**
 * 创建站内信实时流。
 *
 * @param handlers 回调
 * @param deps 可注入依赖（测试用）
 * @returns 控制器
 */
export function createNotifyStream(
  handlers: NotifyStreamHandlers,
  deps?: {
    createEventSource?: (url: string) => EventSource;
    getTicket?: () => Promise<string>;
    incremental?: (lastId: string | number) => Promise<NotificationItem[]>;
    setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
    clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
  },
): NotifyStream {
  const createEventSource =
    deps?.createEventSource ??
    ((url: string) => {
      if (typeof EventSource === 'undefined') throw new Error('EventSource is not supported');
      return new EventSource(url);
    });
  const getTicket = deps?.getTicket ?? (async () => (await notifyApi.streamTicket()).ticket);
  const incremental = deps?.incremental ?? ((lastId: string | number) => notifyApi.incremental(lastId));
  const setTimer = deps?.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps?.clearTimer ?? ((timer) => clearTimeout(timer));

  let source: EventSource | null = null;
  let lastId: string | number = 0;

  /** 雪花编号按长度与字典序比较，避免 Number 精度丢失 */
  function isNewer(id: string): boolean {
    const current = String(lastId);
    return id.length > current.length || (id.length === current.length && id > current);
  }
  let retry = 3000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let stopped = true;
  let status: NotifyStreamStatus = 'idle';

  function updateStatus(next: NotifyStreamStatus) {
    status = next;
    handlers.onStatus?.(next);
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      try {
        const list = await incremental(lastId);
        for (const item of list) {
          if (isNewer(item.id)) lastId = item.id;
          handlers.onNotification?.(item);
        }
      } catch {
        /* 轮询失败下次再试 */
      }
    }, 10_000);
  }

  function stopPolling() {
    if (!pollTimer) return;
    clearInterval(pollTimer);
    pollTimer = null;
  }

  function closeSource() {
    source?.close();
    source = null;
  }

  function scheduleReconnect() {
    if (stopped) return;
    updateStatus('reconnecting');
    startPolling();
    if (timer) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void connect();
    }, retry);
    retry = Math.min(retry * 2, 30_000);
  }

  async function connect() {
    if (stopped) return;
    closeSource();
    updateStatus('connecting');
    try {
      const ticket = await getTicket();
      if (stopped) return;
      if (!ticket) throw new Error('missing ticket');
      const query = new URLSearchParams({ ticket });
      if (String(lastId) !== '0') query.set('lastId', String(lastId));
      const es = createEventSource(`/Notify/Stream?${query.toString()}`);
      source = es;
      es.onopen = () => {
        retry = 3000;
        stopPolling();
        updateStatus('connected');
      };
      es.addEventListener('notification', (event) => {
        const item = parseNotificationEvent((event as MessageEvent).data);
        if (!item) return;
        if (isNewer(item.id)) lastId = item.id;
        handlers.onNotification?.(item);
      });
      es.addEventListener('count', (event) => {
        const count = parseCountEvent((event as MessageEvent).data);
        if (count !== null) handlers.onCount?.(count);
      });
      es.onerror = () => {
        closeSource();
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      retry = 3000;
      void connect();
    },
    stop() {
      stopped = true;
      closeSource();
      stopPolling();
      if (timer) clearTimer(timer);
      timer = null;
      updateStatus('closed');
    },
    reconnect() {
      stopped = false;
      retry = 3000;
      if (timer) clearTimer(timer);
      timer = null;
      void connect();
    },
    status: () => status,
  };
}
