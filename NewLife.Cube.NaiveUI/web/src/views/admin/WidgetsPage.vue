<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.widgets') }}</h2>
        <p class="page-desc">GET /api/Cube/Widget · POST Enable / SaveGroupOrder / SaveGroupItemOrder</p>
      </div>
      <n-space>
        <n-button @click="reload">{{ t('common.refresh') }}</n-button>
        <n-button type="primary" :loading="saving" @click="saveGroupOrder">{{ t('common.save') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>

    <n-grid :cols="'1 l:3-1'" :x-gap="16" :y-gap="16" responsive="screen">
      <n-gi>
        <n-card size="small" :title="t('admin.widgets')">
          <n-data-table
            size="small"
            :columns="columns"
            :data="widgets"
            :loading="loading"
            :row-key="(row: WidgetRow) => row.name"
            :pagination="false"
          />
        </n-card>
      </n-gi>
      <n-gi>
        <n-card size="small" :title="t('widgets.groupOrder')">
          <n-space vertical :size="8">
            <n-input v-model:value="groupOrderText" type="textarea" :rows="3" placeholder="Group1,Group2" />
            <div class="caption muted">{{ t('widgets.groupOrderHint') }}</div>
            <n-divider />
            <div v-for="(names, group) in itemOrder" :key="group" class="item-order">
              <div class="item-order-head">
                <span class="strong">{{ group }}</span>
                <n-button size="tiny" text type="primary" @click="saveItemOrder(String(group), names)">{{ t('common.save') }}</n-button>
              </div>
              <n-input v-model:value="itemOrder[group]" size="small" placeholder="WidgetA,WidgetB" />
            </div>
          </n-space>
        </n-card>
      </n-gi>
    </n-grid>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NCard, NDataTable, NDivider, NGi, NGrid, NInput, NSpace, NSwitch, NTag, useMessage, type DataTableColumns } from 'naive-ui';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';

interface WidgetRow {
  name: string;
  title: string;
  icon?: string;
  category?: string;
  cols?: number;
  enable: boolean;
  adminOnly?: boolean;
}

const message = useMessage();
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const widgets = ref<WidgetRow[]>([]);
const groupOrderText = ref('');
const itemOrder = ref<Record<string, string>>({});

function pick(row: Record<string, unknown>, name: string): unknown {
  if (name in row) return row[name];
  const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
  return hit ? row[hit] : undefined;
}

const columns = computed<DataTableColumns<WidgetRow>>(() => [
  {
    title: t('widgets.widget'),
    key: 'title',
    minWidth: 180,
    render: (row) =>
      h('span', { class: 'widget-cell' }, [
        h('span', { class: 'widget-title' }, row.title || row.name),
        h('span', { class: 'caption muted mono' }, row.name),
      ]),
  },
  { title: t('widgets.group'), key: 'category', width: 120 },
  { title: t('widgets.grid'), key: 'cols', width: 70, align: 'right', render: (row) => row.cols ?? '' },
  {
    title: t('common.enable'),
    key: 'enable',
    width: 90,
    align: 'center',
    render: (row) =>
      h(NSwitch, {
        value: row.enable,
        size: 'small',
        onUpdateValue: (value: boolean) => void toggle(row, value),
      }),
  },
  {
    title: '',
    key: 'tag',
    width: 90,
    render: (row) => (row.adminOnly ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => 'Admin' }) : null),
  },
]);

async function reload() {
  loading.value = true;
  error.value = '';
  try {
    const res = await cubeApi.client.get('/Cube/Widget');
    const payload = (res as { data?: { data?: Record<string, unknown> } }).data?.data ?? {};
    const list = ((payload.widgets as unknown[]) ?? []) as Record<string, unknown>[];
    widgets.value = list.map((row) => ({
      name: String(pick(row, 'name') ?? ''),
      title: String(pick(row, 'title') ?? ''),
      icon: String(pick(row, 'icon') ?? ''),
      category: String(pick(row, 'category') ?? ''),
      cols: Number(pick(row, 'cols') ?? 0) || undefined,
      enable: pick(row, 'enable') !== false,
      adminOnly: !!pick(row, 'adminOnly'),
    }));
    const groups = ((payload.groupOrder as unknown[]) ?? []).map(String);
    groupOrderText.value = groups.join(',');
    const items = (payload.groupItems as Record<string, unknown>) ?? {};
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(items)) next[key] = ((value as unknown[]) ?? []).map(String).join(',');
    itemOrder.value = next;
  } catch (ex) {
    widgets.value = [];
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loading.value = false;
  }
}

async function toggle(row: WidgetRow, enable: boolean) {
  try {
    await cubeApi.client.post('/Cube/Widget/Enable', null, { params: { name: row.name, enable } });
    row.enable = enable;
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function saveGroupOrder() {
  saving.value = true;
  try {
    await cubeApi.client.post('/Cube/Widget/SaveGroupOrder', null, { params: { groups: groupOrderText.value } });
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    saving.value = false;
  }
}

async function saveItemOrder(group: string, names: string) {
  try {
    await cubeApi.client.post('/Cube/Widget/SaveGroupItemOrder', null, { params: { group, names } });
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

onMounted(reload);
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.widget-cell {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
}

.widget-title {
  font-weight: 500;
}

.strong {
  font-weight: 600;
}

.item-order {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
}

.item-order-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>
