<template>
  <n-popover trigger="click" placement="bottom-end" :width="360" @update:show="onShow">
    <template #trigger>
      <n-badge :value="unread > 99 ? '99+' : unread" :show="unread > 0" :max="99" processing>
        <n-button quaternary :aria-label="`${t('notify.bell')} ${t('notify.count', unread)}`" :title="t('notify.bell')">
          <template #icon>
            <n-icon><NotificationsOutline /></n-icon>
          </template>
        </n-button>
      </n-badge>
    </template>

    <div class="notify-bell">
      <div class="bell-head">
        <span class="bell-title">{{ t('notify.bell') }}</span>
        <span class="bell-actions">
          <n-button text size="tiny" type="primary" :disabled="!unread" @click="markAll">{{ t('notify.allRead') }}</n-button>
          <n-button text size="tiny" @click="viewAll">{{ t('notify.viewAll') }}</n-button>
        </span>
      </div>

      <n-spin :show="loading">
        <div v-if="notifyStore.recent.length" class="bell-list">
          <div
            v-for="item in notifyStore.recent"
            :key="item.id"
            :class="['bell-item', { unread: !item.read }]"
            role="button"
            tabindex="0"
            @click="openItem(item)"
            @keydown.enter.prevent="openItem(item)"
          >
            <span class="unread-dot" :class="{ on: !item.read }" />
            <div class="bell-main">
              <div class="bell-item-title">
                <span class="text-ellipsis">{{ item.title || '-' }}</span>
                <n-tag v-if="item.category" size="tiny" :bordered="false">{{ categoryLabel(item.category) }}</n-tag>
              </div>
              <div class="bell-desc text-ellipsis">{{ item.content }}</div>
              <div class="bell-meta">
                <span>{{ formatRelativeTime(item.createTime) }}</span>
                <span v-if="item.level">{{ levelLabel(item.level) }}</span>
                <span>{{ item.read ? t('notify.read') : t('notify.unread') }}</span>
              </div>
            </div>
          </div>
        </div>
        <n-empty v-else :description="t('notify.noUnread')" size="small" class="bell-empty" />
      </n-spin>

      <div class="bell-foot">
        <n-button text size="tiny" type="primary" @click="viewAll">{{ t('notify.viewAll') }}</n-button>
        <span class="bell-status">
          <n-tag size="tiny" :type="statusType" :bordered="false">{{ statusText }}</n-tag>
        </span>
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NBadge, NButton, NEmpty, NIcon, NPopover, NSpin, NTag, useMessage } from 'naive-ui';
import { NotificationsOutline } from '@vicons/ionicons5';
import { useNotifyStore } from '@/stores/notify';
import { categoryLabel, formatRelativeTime, levelLabel, type NotificationItem } from '@/utils/notify';
import { openNotificationLink } from '@/utils/notify-behavior';
import { t } from '@/utils/i18n';

const router = useRouter();
const message = useMessage();
const notifyStore = useNotifyStore();
const loading = ref(false);

const unread = computed(() => notifyStore.unread);
const statusType = computed(() => {
  if (notifyStore.status === 'connected') return 'success';
  if (notifyStore.status === 'reconnecting' || notifyStore.status === 'connecting') return 'warning';
  return 'default';
});
const statusText = computed(() => {
  if (notifyStore.status === 'connected') return t('notify.connected');
  if (notifyStore.status === 'reconnecting' || notifyStore.status === 'connecting') return t('notify.reconnecting');
  return t('notify.disconnected');
});

async function onShow(show: boolean) {
  if (!show) return;
  // 打开铃铛是用户手势，借此申请桌面通知权限；未授权时高优先级消息仍走站内提示。
  void notifyStore.requestDesktopPermission();
  loading.value = true;
  try {
    await notifyStore.refresh();
  } finally {
    loading.value = false;
  }
}

async function markAll() {
  try {
    await notifyStore.markAllRead();
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

function viewAll() {
  void router.push('/notify');
}

function followLink(link: string) {
  openNotificationLink(link, {
    navigate: (href) => {
      void router.push(href).catch(() => {});
    },
    openExternal: (href) => {
      window.open(href, '_blank', 'noopener');
    },
  });
}

async function openItem(item: NotificationItem) {
  try {
    if (!item.read) await notifyStore.markRead(item);
  } catch {
    /* 已读失败不阻塞跳转 */
  }
  if (item.link) {
    followLink(item.link);
    return;
  }
  void router.push({ path: '/notify', query: { id: String(item.id) } });
}

function onNotification(event: Event) {
  const item = (event as CustomEvent<NotificationItem>).detail;
  if (item?.title) message.info(item.title);
}

onMounted(() => window.addEventListener('cube:notification', onNotification));
onBeforeUnmount(() => window.removeEventListener('cube:notification', onNotification));
</script>

<style scoped>
.notify-bell {
  margin: -4px;
}

.bell-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
}

.bell-title {
  font-weight: 600;
  color: var(--text-1);
}

.bell-actions {
  display: inline-flex;
  gap: 8px;
}

.bell-list {
  max-height: 360px;
  overflow-y: auto;
  padding: 4px;
}

.bell-item {
  display: flex;
  gap: 8px;
  padding: 8px;
  border-radius: var(--radius);
  cursor: pointer;
}

.bell-item:hover {
  background: var(--bg-hover);
}

.bell-item.unread {
  background: var(--brand-soft);
}

.unread-dot {
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: 50%;
  background: transparent;
  flex-shrink: 0;
}

.unread-dot.on {
  background: var(--brand);
}

.bell-main {
  min-width: 0;
  flex: 1;
}

.bell-item-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
}

.bell-desc {
  margin-top: 2px;
  color: var(--text-3);
  font-size: 12px;
}

.bell-meta {
  display: flex;
  gap: 8px;
  margin-top: 3px;
  color: var(--text-4);
  font-size: 11px;
}

.bell-empty {
  padding: 24px 0;
}

.bell-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--border);
}

.bell-status {
  font-size: 11px;
}
</style>
