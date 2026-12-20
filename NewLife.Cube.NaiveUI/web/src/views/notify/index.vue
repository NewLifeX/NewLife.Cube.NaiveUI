<template>
  <div class="notify-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('notify.title') }}</h2>
        <p class="page-desc">
          {{ t('notify.count', notifyStore.unread) }} · {{ t('notify.todayNew', todayCount) }} ·
          {{ statusText }} · {{ t('notify.lastSync', lastSyncText) }}
        </p>
      </div>
      <n-space>
        <n-button :disabled="!notifyStore.unread" @click="markAllRead">
          <template #icon><n-icon><CheckmarkDoneOutline /></n-icon></template>
          {{ t('notify.allRead') }}
        </n-button>
        <n-button @click="scrollToPreferences">
          <template #icon><n-icon><SettingsOutline /></n-icon></template>
          {{ t('notify.preferences') }}
        </n-button>
      </n-space>
    </div>

    <div class="notify-layout">
      <!-- 消息列表 -->
      <div class="notify-main">
        <n-card size="small" class="list-card">
          <div class="category-bar">
            <n-radio-group v-model:value="filter.category" size="small" @update:value="reload">
              <n-radio-button value="">{{ t('common.all') }}</n-radio-button>
              <n-radio-button v-for="category in NOTIFY_CATEGORIES" :key="category" :value="category">
                {{ categoryLabel(category) }}
              </n-radio-button>
            </n-radio-group>
          </div>

          <div class="filter-bar">
            <n-input v-model:value="filter.key" :placeholder="t('notify.keyword')" clearable style="flex: 1; min-width: 160px" @keydown.enter="reload" />
            <n-select v-model:value="filter.read" :options="readOptions" style="width: 120px" @update:value="reload" />
            <n-select v-model:value="filter.range" :options="rangeOptions" style="width: 130px" @update:value="reload" />
            <n-button type="primary" @click="reload">{{ t('notify.filter') }}</n-button>
            <n-button @click="resetFilter">{{ t('common.reset') }}</n-button>
          </div>

          <n-spin :show="loading">
            <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>
            <div v-if="items.length" class="notice-list">
              <div
                v-for="item in items"
                :key="item.id"
                :class="['notice-item', { unread: !item.read, active: detail?.id === item.id }]"
                role="button"
                tabindex="0"
                @click="openItem(item)"
                @keydown.enter.prevent="openItem(item)"
              >
                <span class="unread-dot" :class="{ on: !item.read }" />
                <div class="notice-main">
                  <div class="notice-title">
                    <span class="text-ellipsis">{{ item.title || '-' }}</span>
                    <n-tag size="tiny" :type="levelTagType(item.level)" :bordered="false">{{ levelLabel(item.level) }}</n-tag>
                    <n-tag size="tiny" :bordered="false">{{ categoryLabel(item.category) }}</n-tag>
                  </div>
                  <div class="notice-content">{{ item.content }}</div>
                  <div class="notice-meta">
                    <span>{{ formatRelativeTime(item.createTime) }}</span>
                    <span>{{ item.read ? t('notify.read') : t('notify.unread') }}</span>
                    <span v-if="item.handled" class="cell-success">{{ t('notify.handled') }}</span>
                    <span v-if="item.bizId" class="mono">{{ item.bizId }}</span>
                  </div>
                </div>
                <div class="notice-actions" @click.stop>
                  <n-button v-if="!item.read" text size="tiny" type="primary" @click="markRead(item)">{{ t('notify.markRead') }}</n-button>
                  <n-popconfirm v-if="canDeleteNotification(item, isAdmin)" @positive-click="remove(item)">
                    <template #trigger>
                      <n-button text size="tiny" type="error">{{ t('notify.delete') }}</n-button>
                    </template>
                    {{ t('notify.deleteConfirm') }}
                  </n-popconfirm>
                </div>
              </div>
            </div>
            <n-empty v-else :description="t('notify.empty')" class="empty" />
          </n-spin>

          <div class="list-foot">
            <n-pagination
              v-model:page="page.pageIndex"
              v-model:page-size="page.pageSize"
              :item-count="page.totalCount"
              :page-sizes="[10, 20, 50]"
              show-size-picker
              @update:page="reload"
              @update:page-size="reload"
            />
          </div>
        </n-card>
      </div>

      <!-- 右侧：详情 / 偏好 / 设备 / SSE -->
      <div class="notify-side">
        <n-space vertical :size="16">
          <n-card size="small" :title="t('notify.detail')">
            <template v-if="detail">
              <div class="detail-title">{{ detail.title }}</div>
              <n-space :size="6" class="mt-2">
                <n-tag size="small" :type="levelTagType(detail.level)" :bordered="false">{{ levelLabel(detail.level) }}</n-tag>
                <n-tag size="small" :bordered="false">{{ categoryLabel(detail.category) }}</n-tag>
                <n-tag size="small" :type="detail.read ? 'success' : 'warning'" :bordered="false">
                  {{ detail.read ? t('notify.read') : t('notify.unread') }}
                </n-tag>
                <n-tag v-if="detail.handled" size="small" type="info" :bordered="false">{{ t('notify.handled') }}</n-tag>
              </n-space>
              <div class="detail-content" v-html="renderSafeContent(detail.content)"></div>
              <n-descriptions :column="1" size="small" bordered class="mt-3">
                <n-descriptions-item :label="t('notify.bizId')"><span class="mono">{{ detail.bizId || '-' }}</span></n-descriptions-item>
                <n-descriptions-item :label="t('notify.createdAt')"><span class="mono">{{ detail.createTime || '-' }}</span></n-descriptions-item>
                <n-descriptions-item :label="t('notify.readAt')"><span class="mono">{{ detail.readTime || '-' }}</span></n-descriptions-item>
                <n-descriptions-item v-if="detail.handledBy" :label="t('notify.handledBy')">{{ detail.handledBy }}</n-descriptions-item>
                <n-descriptions-item v-if="detail.handledTime" :label="t('notify.handledTime')">{{ detail.handledTime }}</n-descriptions-item>
                <n-descriptions-item v-if="detail.link" :label="t('notify.link')">
                  <a v-if="detailLink" :href="detailLink.href" @click.prevent="followLink(detail.link)">{{ detail.link }}</a>
                  <span v-else class="mono">{{ detail.link }}</span>
                </n-descriptions-item>
              </n-descriptions>
              <div v-if="!detail.handled" class="handle-box">
                <n-input v-model:value="handleResult" type="textarea" :rows="2" :placeholder="t('notify.handlePlaceholder')" />
                <n-space justify="end" class="mt-2">
                  <n-button v-if="!detail.read" size="small" @click="markRead(detail)">{{ t('notify.markRead') }}</n-button>
                  <n-button size="small" type="primary" :loading="handling" :disabled="!detail.bizId || handling" @click="handle(detail)">
                    {{ t('notify.submitHandle') }}
                  </n-button>
                </n-space>
              </div>
            </template>
            <n-empty v-else :description="t('notify.noDetail')" size="small" />
          </n-card>

          <n-card ref="preferencesCard" size="small" :title="t('notify.preferences')">
            <table class="pref-table">
              <thead>
                <tr>
                  <th>{{ t('notify.category') }}</th>
                  <th>{{ t('notify.inApp') }}</th>
                  <th>{{ t('notify.mail') }}</th>
                  <th>{{ t('notify.sms') }}</th>
                  <th>{{ t('notify.push') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in preferences" :key="row.category">
                  <td>{{ categoryLabel(row.category) }}</td>
                  <td v-for="channel in NOTIFY_CHANNELS" :key="channel">
                    <n-switch
                      size="small"
                      :value="row.channels.includes(channel)"
                      :disabled="savingCategories.includes(row.category)"
                      @update:value="(v: boolean) => toggleChannel(row, channel, v)"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </n-card>

          <n-card size="small" :title="t('notify.device')">
            <n-space vertical :size="10">
              <n-input v-model:value="deviceToken" :placeholder="t('notify.devicePlaceholder')" clearable />
              <n-space>
                <n-select v-model:value="devicePlatform" :options="platformOptions" style="width: 130px" />
                <n-button type="primary" :loading="deviceBusy" :disabled="deviceBusy || !deviceToken.trim()" @click="registerDevice">
                  {{ t('notify.register') }}
                </n-button>
                <n-button :loading="deviceBusy" :disabled="deviceBusy || !deviceToken.trim()" @click="unregisterDevice(deviceToken)">
                  {{ t('notify.unregister') }}
                </n-button>
              </n-space>
              <div v-for="device in devices" :key="device.token" class="device-row">
                <span class="mono text-ellipsis">{{ shortToken(device.token) }}</span>
                <n-tag size="tiny" :bordered="false">{{ device.platform }}</n-tag>
                <n-button text size="tiny" type="error" :disabled="deviceBusy" @click="unregisterDevice(device.token)">{{ t('notify.unregister') }}</n-button>
              </div>
              <div class="caption muted">{{ t('notify.device') }}</div>
            </n-space>
          </n-card>

          <n-card size="small" :title="t('notify.sse')">
            <n-space vertical :size="8">
              <n-space align="center">
                <n-tag size="small" :type="statusType" :bordered="false">{{ statusText }}</n-tag>
                <span class="caption muted">{{ t('notify.ticket') }} · 60s</span>
              </n-space>
              <div class="caption muted">{{ t('notify.pollFallback') }} · {{ lastEventText }}</div>
              <n-button size="small" @click="notifyStore.reconnect()">{{ t('notify.reconnect') }}</n-button>
            </n-space>
          </n-card>
        </n-space>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  NAlert, NButton, NCard, NDescriptions, NDescriptionsItem, NEmpty, NIcon, NInput, NPagination,
  NPopconfirm, NRadioButton, NRadioGroup, NSelect, NSpace, NSpin, NSwitch, NTag, useMessage,
} from 'naive-ui';
import { CheckmarkDoneOutline, SettingsOutline } from '@vicons/ionicons5';
import { useNotifyStore } from '@/stores/notify';
import { useUserStore } from '@/stores/user';
import {
  NOTIFY_CATEGORIES, NOTIFY_CHANNELS, categoryLabel, formatRelativeTime, levelLabel, levelTagType, notifyApi,
  type NotificationItem, type NotificationPreference,
} from '@/utils/notify';
import {
  applyNotificationHandled, applyNotificationRead, applyPersonalReadAll, canDeleteNotification,
  normalizeDeviceToken, openNotificationLink, resolveNotificationLink, runWithDeviceToken, togglePreferenceChannel,
} from '@/utils/notify-behavior';
import { renderSafeContent } from '@/utils/sanitize';
import { t } from '@/utils/i18n';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const notifyStore = useNotifyStore();
const userStore = useUserStore();
const isAdmin = computed(() => userStore.userInfo?.isSystemAdmin === true);

const loading = ref(false);
const error = ref('');
const items = ref<NotificationItem[]>([]);
const detail = ref<NotificationItem | null>(null);
const handleResult = ref('');
const handling = ref(false);
const lastSync = ref<Date | null>(null);
const lastEvent = ref<Date | null>(null);

const filter = reactive({ category: '', read: 'all' as 'all' | 'read' | 'unread', range: '7', key: '' });
const page = reactive({ pageIndex: 1, pageSize: 20, totalCount: 0 });
let reloadSeq = 0;
let handledQueryId = '';

const readOptions = computed(() => [
  { label: t('common.all'), value: 'all' },
  { label: t('notify.unread'), value: 'unread' },
  { label: t('notify.read'), value: 'read' },
]);
const rangeOptions = computed(() => [
  { label: t('notify.range7'), value: '7' },
  { label: t('notify.range30'), value: '30' },
  { label: t('notify.rangeAll'), value: 'all' },
]);

const todayCount = computed(() => {
  const today = new Date().toDateString();
  return items.value.filter((item) => item.createTime && new Date(String(item.createTime).replace(' ', 'T')).toDateString() === today).length;
});
const lastSyncText = computed(() => (lastSync.value ? lastSync.value.toLocaleTimeString() : '-'));
const lastEventText = computed(() => (lastEvent.value ? lastEvent.value.toLocaleTimeString() : '-'));
const detailLink = computed(() => resolveNotificationLink(detail.value?.link));

const statusType = computed(() => (notifyStore.status === 'connected' ? 'success' : notifyStore.status === 'reconnecting' ? 'warning' : 'default'));
const statusText = computed(() => {
  if (notifyStore.status === 'connected') return t('notify.connected');
  if (notifyStore.status === 'reconnecting' || notifyStore.status === 'connecting') return t('notify.reconnecting');
  return t('notify.disconnected');
});

function rangeStart(): string {
  if (filter.range === 'all') return '';
  const date = new Date();
  date.setDate(date.getDate() - Number(filter.range));
  return date.toISOString().slice(0, 10);
}

function mergeDetail(current: NotificationItem, fresh: NotificationItem): NotificationItem {
  return {
    ...current,
    ...fresh,
    read: fresh.read,
    handled: fresh.handled,
    readTime: fresh.readTime ?? current.readTime,
    readChannel: fresh.readChannel ?? current.readChannel,
    handledBy: fresh.handledBy ?? current.handledBy,
    handledTime: fresh.handledTime ?? current.handledTime,
  };
}

function followLink(link?: string | null) {
  openNotificationLink(link, {
    navigate: (href) => {
      void router.push(href).catch(() => {});
    },
    openExternal: (href) => {
      window.open(href, '_blank', 'noopener');
    },
  });
}

async function reload() {
  const seq = ++reloadSeq;
  loading.value = true;
  error.value = '';
  try {
    const result = await notifyApi.list({
      pageIndex: page.pageIndex,
      pageSize: page.pageSize,
      category: filter.category || undefined,
      read: filter.read === 'all' ? undefined : filter.read === 'read',
      start: rangeStart() || undefined,
      key: filter.key || undefined,
    });
    if (seq !== reloadSeq) return;
    items.value = result.items;
    page.totalCount = result.totalCount;
    lastSync.value = new Date();
    const queryId = String(route.query.id ?? '');
    if (!queryId) handledQueryId = '';
    if (queryId && queryId !== handledQueryId) {
      handledQueryId = queryId;
      const hit = result.items.find((item) => String(item.id) === queryId);
      if (hit) await loadDetail(hit);
    }
    if (detail.value) {
      const fresh = result.items.find((item) => item.id === detail.value?.id);
      if (fresh) detail.value = mergeDetail(detail.value, fresh);
    } else if (result.items.length && seq === reloadSeq) {
      // 自动预览不标记已读，避免刷新/跨标签同步时把未读消息误读。
      await loadDetail(result.items[0]);
    }
  } catch (ex) {
    if (seq === reloadSeq) error.value = ex instanceof Error ? ex.message : t('notify.loadFailed');
  } finally {
    if (seq === reloadSeq) loading.value = false;
  }
}

function resetFilter() {
  filter.category = '';
  filter.read = 'all';
  filter.range = '7';
  filter.key = '';
  page.pageIndex = 1;
  void reload();
}

async function loadDetail(item: NotificationItem) {
  detail.value = item;
  handleResult.value = '';
  try {
    const full = await notifyApi.detail(item.id);
    if (full && detail.value?.id === item.id) detail.value = full;
  } catch {
    /* 详情失败保留列表行 */
  }
}

async function select(item: NotificationItem) {
  await loadDetail(item);
  const current = detail.value;
  if (current && !current.read) await markRead(current);
}

async function openItem(item: NotificationItem) {
  await select(item);
  if (item.link) followLink(item.link);
}

async function markRead(item: NotificationItem) {
  if (item.read) return;
  try {
    await notifyStore.markRead(item);
    items.value = applyNotificationRead(items.value, item, 'InApp');
    if (detail.value) detail.value = applyNotificationRead([detail.value], item, 'InApp')[0];
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function markAllRead() {
  try {
    await notifyStore.markAllRead();
    // 与后端一致：全部已读只落个人消息，共享消息保持原状态。
    items.value = applyPersonalReadAll(items.value);
    if (detail.value) detail.value = applyPersonalReadAll([detail.value])[0];
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function handle(item: NotificationItem) {
  if (!item.bizId || item.handled || handling.value) return;
  handling.value = true;
  try {
    const ok = await notifyStore.handle(item, handleResult.value);
    if (!ok) return;
    items.value = applyNotificationHandled(items.value, item);
    if (detail.value) detail.value = applyNotificationHandled([detail.value], item)[0];
    handleResult.value = '';
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    handling.value = false;
  }
}

async function remove(item: NotificationItem) {
  if (!canDeleteNotification(item, isAdmin.value)) return;
  try {
    const ok = await notifyStore.remove(item, isAdmin.value);
    if (!ok) return;
    items.value = items.value.filter((entry) => entry.id !== item.id);
    if (detail.value?.id === item.id) {
      detail.value = null;
      if (items.value.length) await loadDetail(items.value[0]);
    }
    page.totalCount = Math.max(0, page.totalCount - 1);
    if (!items.value.length && page.pageIndex > 1) {
      page.pageIndex -= 1;
      await reload();
    }
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

// ── 通知偏好（逐项切换即保存） ──
const preferences = ref<NotificationPreference[]>([]);
const savingCategories = ref<string[]>([]);
const preferencesCard = ref<{ $el?: HTMLElement } | null>(null);

async function loadPreferences() {
  try {
    const list = await notifyApi.preferences();
    preferences.value = NOTIFY_CATEGORIES.map((category) => {
      const hit = list.find((item) => item.category === category);
      return { category, channels: hit?.channels?.length ? hit.channels : [...NOTIFY_CHANNELS] };
    });
  } catch {
    preferences.value = NOTIFY_CATEGORIES.map((category) => ({ category, channels: [...NOTIFY_CHANNELS] }));
  }
}

async function toggleChannel(row: NotificationPreference, channel: string, enabled: boolean) {
  if (savingCategories.value.includes(row.category)) return;
  const previous = [...row.channels];
  const next = togglePreferenceChannel(previous, channel, enabled);
  row.channels = next;
  savingCategories.value = [...savingCategories.value, row.category];
  try {
    await notifyApi.savePreferences(row.category, next);
    message.success(t('notify.preferenceSaved'));
  } catch (ex) {
    row.channels = previous;
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    savingCategories.value = savingCategories.value.filter((item) => item !== row.category);
  }
}

function scrollToPreferences() {
  const el = preferencesCard.value?.$el as HTMLElement | undefined;
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── 移动端推送设备 ──
const DEVICE_KEY = 'cube.naive.devices';
const deviceToken = ref('');
const devicePlatform = ref('Web');
const deviceBusy = ref(false);
const devices = ref<Array<{ token: string; platform: string }>>([]);

const platformOptions = [
  { label: 'Web', value: 'Web' },
  { label: 'Android', value: 'Android' },
  { label: 'iOS', value: 'iOS' },
];

function loadDevices() {
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    const list = raw ? (JSON.parse(raw) as Array<{ token: string; platform: string }>) : [];
    devices.value = Array.isArray(list) ? list : [];
  } catch {
    devices.value = [];
  }
}

function saveDevices() {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(devices.value));
  } catch {
    /* ignore */
  }
}

function shortToken(token: string): string {
  return token.length > 18 ? `${token.slice(0, 10)}…${token.slice(-6)}` : token;
}

async function registerDevice() {
  if (deviceBusy.value) return;
  deviceBusy.value = true;
  try {
    await runWithDeviceToken(
      deviceToken.value,
      async (token) => {
        await notifyApi.registerDevice(token, devicePlatform.value);
        const existing = devices.value.find((item) => item.token === token);
        if (existing) existing.platform = devicePlatform.value;
        else devices.value.push({ token, platform: devicePlatform.value });
        saveDevices();
        deviceToken.value = token;
        message.success(t('notify.registered'));
      },
      () => message.warning(t('notify.deviceMissing')),
    );
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    deviceBusy.value = false;
  }
}

async function unregisterDevice(rawToken: string) {
  if (deviceBusy.value) return;
  deviceBusy.value = true;
  try {
    await runWithDeviceToken(
      rawToken,
      async (token) => {
        await notifyApi.unregisterDevice(token);
        devices.value = devices.value.filter((item) => item.token !== token);
        saveDevices();
        if (normalizeDeviceToken(deviceToken.value) === token) deviceToken.value = '';
        message.success(t('notify.unregistered'));
      },
      () => message.warning(t('notify.deviceMissing')),
    );
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    deviceBusy.value = false;
  }
}

function onNotification() {
  lastEvent.value = new Date();
  void reload();
}

onMounted(async () => {
  loadDevices();
  window.addEventListener('cube:notification', onNotification);
  window.addEventListener('cube:notify-sync', onNotification);
  await Promise.all([reload(), loadPreferences()]);
  await notifyStore.init();
  lastEvent.value = new Date();
});

onBeforeUnmount(() => {
  window.removeEventListener('cube:notification', onNotification);
  window.removeEventListener('cube:notify-sync', onNotification);
});
</script>

<style scoped>
.notify-page {
  padding: 0 4px 16px;
}

.notify-layout {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(320px, 1fr);
  gap: 16px;
  align-items: start;
}

.notify-side {
  position: sticky;
  top: 12px;
}

@media (max-width: 1199px) {
  .notify-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .notify-side {
    position: static;
  }
}

.category-bar {
  margin-bottom: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.notice-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.notice-item {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: background 0.15s;
}

.notice-item:hover {
  background: var(--bg-hover);
}

.notice-item.unread {
  background: var(--brand-soft);
}

.notice-item.active {
  border-color: var(--brand);
}

.unread-dot {
  width: 6px;
  height: 6px;
  margin-top: 7px;
  border-radius: 50%;
  background: transparent;
  flex-shrink: 0;
}

.unread-dot.on {
  background: var(--brand);
}

.notice-main {
  flex: 1;
  min-width: 0;
}

.notice-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  color: var(--text-1);
}

.notice-content {
  margin-top: 3px;
  color: var(--text-3);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-meta {
  display: flex;
  gap: 10px;
  margin-top: 4px;
  color: var(--text-4);
  font-size: 11px;
}

.notice-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.list-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.detail-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.detail-content {
  margin-top: 10px;
  line-height: 1.7;
  color: var(--text-2);
  word-break: break-word;
}

.handle-box {
  margin-top: 12px;
}

.pref-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.pref-table th,
.pref-table td {
  padding: 6px 4px;
  border-bottom: 1px solid var(--border);
  text-align: center;
}

.pref-table th:first-child,
.pref-table td:first-child {
  text-align: left;
}

.device-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mt-2 {
  margin-top: 8px;
}

.mt-3 {
  margin-top: 12px;
}

.mb-3 {
  margin-bottom: 12px;
}

.empty {
  padding: 32px 0;
}
</style>
