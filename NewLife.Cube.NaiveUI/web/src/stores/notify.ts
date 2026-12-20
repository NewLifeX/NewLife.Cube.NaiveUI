import { defineStore } from 'pinia';
import {
  applyNotificationHandled,
  applyNotificationRead,
  applyPersonalReadAll,
  buildDesktopNotification,
  canDeleteNotification,
  isSameNotificationGroup,
  openNotificationLink,
} from '@/utils/notify-behavior';
import {
  createNotifyStream,
  notifyApi,
  type NotificationItem,
  type NotifyStream,
  type NotifyStreamStatus,
} from '@/utils/notify';
import { createNotifySync, type NotifySync, type NotifySyncKind } from '@/utils/notify-sync';

/** 模块级实时流（不进入 Pinia 状态，避免被序列化） */
let stream: NotifyStream | null = null;
/** 模块级跨标签同步器与页面可见性监听 */
let sync: NotifySync | null = null;
let visibilityHandler: (() => void) | null = null;
/** 正被某个调用处理中的业务编号，避免连点重复提交 */
const handlingBizIds = new Set<string>();

function emitLocal(type: string, detail?: unknown) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(type, detail === undefined ? undefined : { detail }));
}

function broadcast(kind: NotifySyncKind = 'changed') {
  try {
    sync?.publish(kind);
  } catch {
    /* 跨标签同步失败不影响主流程 */
  }
}

function releaseSync() {
  try {
    sync?.close();
  } catch {
    /* ignore */
  }
  sync = null;
  if (visibilityHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityHandler);
  }
  visibilityHandler = null;
}

function showDesktopNotification(item: NotificationItem) {
  const payload = buildDesktopNotification(item);
  if (!payload) return;
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    const notice = new Notification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      requireInteraction: payload.requireInteraction,
    });
    notice.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      if (!item.link) return;
      openNotificationLink(item.link, {
        navigate: (href) => window.location.assign(href),
        openExternal: (href) => {
          window.open(href, '_blank', 'noopener');
        },
      });
    };
  } catch {
    /* 桌面通知不可用时保留站内提示 */
  }
}

export const useNotifyStore = defineStore('notify', {
  state: () => ({
    unread: 0,
    recent: [] as NotificationItem[],
    status: 'idle' as NotifyStreamStatus,
    initialized: false,
  }),
  actions: {
    async fetchCount() {
      try {
        this.unread = await notifyApi.count();
      } catch {
        /* 未登录或接口不可用时保持原值 */
      }
    },
    async fetchRecent() {
      try {
        this.recent = await notifyApi.recent(10);
      } catch {
        /* 忽略 */
      }
    },
    async refresh() {
      await Promise.all([this.fetchCount(), this.fetchRecent()]);
    },
    ingest(item: NotificationItem) {
      if (!item) return;
      const existing = this.recent.find((entry) => entry.id === item.id);
      if (existing) {
        // 同一消息可能同时来自 SSE 与轮询；合并已读/已处理状态，不重复累加未读、不重复弹桌面通知。
        const merged: NotificationItem = {
          ...existing,
          ...item,
          read: existing.read === true || item.read === true,
          handled: existing.handled === true || item.handled === true,
          readTime: item.readTime ?? existing.readTime,
          readChannel: item.readChannel ?? existing.readChannel,
          handledBy: item.handledBy ?? existing.handledBy,
          handledTime: item.handledTime ?? existing.handledTime,
        };
        this.recent = [merged, ...this.recent.filter((entry) => entry.id !== item.id)].slice(0, 10);
        return;
      }
      if (!item.read) this.unread += 1;
      this.recent = [item, ...this.recent].slice(0, 10);
      emitLocal('cube:notification', item);
      showDesktopNotification(item);
      broadcast('notification');
    },
    async markRead(item: NotificationItem) {
      if (!item) return;
      await notifyApi.read({ id: item.id, bizId: item.bizId, channel: 'InApp' });
      // 团队共享消息后端会同步同 BizId 全组已读，本地按 BizId 联动避免其它行仍显示未读。
      this.recent = applyNotificationRead(this.recent, item, 'InApp');
      await this.fetchCount();
      emitLocal('cube:notify-sync', { kind: 'read' });
      broadcast('changed');
    },
    async markAllRead() {
      const count = await notifyApi.readAll();
      // 后端只标记个人消息；共享消息保持未读，未读数必须回读服务端而不是直接清零。
      this.recent = applyPersonalReadAll(this.recent);
      await this.fetchCount();
      emitLocal('cube:notify-sync', { kind: 'readAll' });
      broadcast('changed');
      return count;
    },
    async handle(item: NotificationItem, result = '') {
      if (!item?.bizId || item.handled) return false;
      if (handlingBizIds.has(item.bizId)) return false;
      if (this.recent.some((entry) => isSameNotificationGroup(entry, item) && entry.handled === true)) return false;
      const bizId = item.bizId;
      handlingBizIds.add(bizId);
      try {
        await notifyApi.handle({ bizId, result });
        try {
          item.read = true;
          item.handled = true;
        } catch {
          /* 入参只读时仍以 store 内状态为准 */
        }
        this.recent = applyNotificationHandled(this.recent, item);
        await this.fetchCount();
        emitLocal('cube:notify-sync', { kind: 'handle' });
        broadcast('changed');
        return true;
      } finally {
        handlingBizIds.delete(bizId);
      }
    },
    async remove(target: NotificationItem | string | number, admin = false) {
      if (target === null || target === undefined) return false;
      const item = typeof target === 'object' ? target : this.recent.find((entry) => entry.id === String(target));
      const id = typeof target === 'object' ? target.id : target;
      if (item && !canDeleteNotification(item, admin)) return false;
      await notifyApi.remove(id);
      const removedId = String(typeof target === 'object' ? target.id : target);
      this.recent = this.recent.filter((entry) => entry.id !== removedId);
      await this.fetchCount();
      emitLocal('cube:notify-sync', { kind: 'remove' });
      broadcast('changed');
      return true;
    },
    async init() {
      if (this.initialized) return;
      this.initialized = true;
      this.startSync();
      await this.refresh();
      if (!this.initialized) {
        this.unread = 0;
        this.recent = [];
        return;
      }
      this.startStream();
    },
    /** 当前标签页初始化时挂上跨标签通道与页面可见性监听。 */
    startSync() {
      if (!sync) {
        sync = createNotifySync((kind) => {
          void this.handleExternalSync(kind);
        });
      }
      if (!visibilityHandler && typeof document !== 'undefined') {
        visibilityHandler = () => {
          if (document.visibilityState !== 'visible') return;
          void this.handleExternalSync('visibility');
        };
        document.addEventListener('visibilitychange', visibilityHandler);
      }
    },
    /** 其它标签变更或页面回到前台：刷新未读数/最近消息，并通知通知中心刷新列表。 */
    async handleExternalSync(reason?: string) {
      await this.refresh();
      emitLocal('cube:notify-sync', { kind: reason, external: true });
    },
    startStream() {
      if (stream) return;
      stream = createNotifyStream({
        onNotification: (item) => this.ingest(item),
        onCount: (count) => {
          const changed = count !== this.unread;
          this.unread = count;
          if (changed) void this.refreshAfterCountChange();
        },
        onStatus: (status) => (this.status = status),
      });
      stream.start();
    },
    async refreshAfterCountChange() {
      await this.fetchRecent();
      emitLocal('cube:notify-sync', { kind: 'count', external: true });
    },
    async requestDesktopPermission() {
      if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
      if (Notification.permission !== 'default') return;
      try {
        await Notification.requestPermission();
      } catch {
        /* 用户拒绝或浏览器不支持，不影响站内提示 */
      }
    },
    reconnect() {
      stream?.reconnect();
    },
    stop() {
      stream?.stop();
      stream = null;
      releaseSync();
      this.status = 'idle';
      this.initialized = false;
    },
    reset() {
      this.stop();
      handlingBizIds.clear();
      this.unread = 0;
      this.recent = [];
    },
  },
});
