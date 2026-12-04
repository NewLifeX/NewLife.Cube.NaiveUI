import { defineStore } from 'pinia';
import {
  createNotifyStream,
  notifyApi,
  type NotificationItem,
  type NotifyStream,
  type NotifyStreamStatus,
} from '@/utils/notify';

/** 模块级实时流（不进入 Pinia 状态，避免被序列化） */
let stream: NotifyStream | null = null;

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
      if (!item.read) this.unread += 1;
      const index = this.recent.findIndex((entry) => entry.id === item.id);
      if (index >= 0) this.recent.splice(index, 1);
      this.recent.unshift(item);
      if (this.recent.length > 10) this.recent.length = 10;
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cube:notification', { detail: item }));
    },
    async markRead(item: NotificationItem) {
      await notifyApi.read({ id: item.id, bizId: item.bizId });
      if (!item.read) this.unread = Math.max(0, this.unread - 1);
      const current = this.recent.find((entry) => entry.id === item.id);
      if (current) current.read = true;
    },
    async markAllRead() {
      await notifyApi.readAll();
      this.unread = 0;
      this.recent = this.recent.map((item) => ({ ...item, read: true }));
    },
    async remove(id: string | number) {
      await notifyApi.remove(id);
      const current = this.recent.find((entry) => entry.id === id);
      if (current && !current.read) this.unread = Math.max(0, this.unread - 1);
      this.recent = this.recent.filter((entry) => entry.id !== id);
    },
    async init() {
      if (this.initialized) return;
      this.initialized = true;
      await this.refresh();
      this.startStream();
    },
    startStream() {
      if (stream) return;
      stream = createNotifyStream({
        onNotification: (item) => this.ingest(item),
        onCount: (count) => (this.unread = count),
        onStatus: (status) => (this.status = status),
      });
      stream.start();
    },
    reconnect() {
      stream?.reconnect();
    },
    stop() {
      stream?.stop();
      stream = null;
      this.status = 'idle';
      this.initialized = false;
    },
    reset() {
      this.stop();
      this.unread = 0;
      this.recent = [];
    },
  },
});
