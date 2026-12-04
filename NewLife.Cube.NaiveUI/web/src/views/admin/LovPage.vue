<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.lov') }}</h2>
        <p class="page-desc">{{ t('lov.pageHint') }}</p>
      </div>
      <n-space>
        <n-input v-model:value="keyword" :placeholder="t('lov.keywordPlaceholder')" clearable style="width: 200px" @keydown.enter="reload" />
        <n-button @click="reload">{{ t('common.refresh') }}</n-button>
        <n-button type="primary" @click="openAdd">{{ t('common.add') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>

    <n-card size="small">
      <n-data-table
        size="small"
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="(row: LovRow) => row.lovCode"
        :pagination="paginationObject"
        :remote="true"
        @update:page="onPage"
      />
    </n-card>

    <n-modal v-model:show="editorVisible" preset="card" :title="editing ? t('common.edit') : t('common.add')" style="width: 560px; max-width: 96vw">
      <n-alert v-if="editorError" type="error" :bordered="false" class="mb-3">{{ editorError }}</n-alert>
      <n-form :model="form" label-placement="top">
        <n-grid :cols="'1 s:2'" :x-gap="12" responsive="screen">
          <n-gi>
            <n-form-item :label="t('lov.code')" required>
              <n-input v-model:value="form.lovCode" :disabled="editing" :placeholder="t('lov.codePlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('common.name')" required><n-input v-model:value="form.name" /></n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('common.type')">
              <n-select v-model:value="form.type" :options="typeOptions" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('common.enable')"><n-switch v-model:value="form.enabled" /></n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('lov.valueField')"><n-input v-model:value="form.valueField" placeholder="value" /></n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('lov.displayField')"><n-input v-model:value="form.labelField" placeholder="name" /></n-form-item>
          </n-gi>
          <n-gi :span="2">
            <n-form-item :label="t('common.description')"><n-input v-model:value="form.remark" type="textarea" :rows="2" /></n-form-item>
          </n-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="editorVisible = false">{{ t('common.cancel') }}</n-button>
          <n-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import {
  NButton, NDataTable, NForm, NFormItem, NGi, NGrid, NInput, NModal, NSelect, NSpace, NSwitch, NTag,
  useDialog, useMessage, type DataTableColumns, type PaginationProps,
} from 'naive-ui';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';

interface LovRow {
  lovCode: string;
  name: string;
  type: string;
  valueField?: string;
  labelField?: string;
  source?: string;
  enabled?: boolean;
  remark?: string;
  createTime?: string;
  updateTime?: string;
}

const message = useMessage();
const dialog = useDialog();

const loading = ref(false);
const saving = ref(false);
const error = ref('');
const editorError = ref('');
const keyword = ref('');
const rows = ref<LovRow[]>([]);
const page = reactive({ pageIndex: 1, pageSize: 20, totalCount: 0 });
const editorVisible = ref(false);
const editing = ref(false);
const form = reactive({
  lovCode: '',
  name: '',
  type: 'ENUM',
  valueField: '',
  labelField: '',
  enabled: true,
  remark: '',
});

const typeOptions = [
  { label: 'ENUM', value: 'ENUM' },
  { label: 'LIST', value: 'LIST' },
];

const paginationObject = computed<PaginationProps>(() => ({
  page: page.pageIndex,
  pageSize: page.pageSize,
  itemCount: page.totalCount,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  prefix: () => t('common.total', page.totalCount),
}));

function pick(row: Record<string, unknown>, name: string): unknown {
  if (name in row) return row[name];
  const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
  return hit ? row[hit] : undefined;
}

const columns = computed<DataTableColumns<LovRow>>(() => [
  { title: t('lov.code'), key: 'lovCode', minWidth: 180, render: (row) => h('span', { class: 'mono' }, row.lovCode) },
  { title: t('common.name'), key: 'name', minWidth: 160 },
  { title: t('common.type'), key: 'type', width: 90, render: (row) => h(NTag, { size: 'tiny', bordered: false, type: row.type === 'LIST' ? 'info' : 'success' }, { default: () => row.type }) },
  { title: t('lov.valueField'), key: 'valueField', width: 110 },
  { title: t('lov.displayField'), key: 'labelField', width: 110 },
  {
    title: t('common.status'),
    key: 'enabled',
    width: 80,
    render: (row) => h(NTag, { size: 'tiny', bordered: false, type: row.enabled ? 'success' : 'default' }, { default: () => (row.enabled ? t('common.enable') : t('common.disable')) }),
  },
  { title: t('admin.modified'), key: 'updateTime', width: 170 },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 130,
    render: (row) =>
      h(NSpace, { size: 2 }, {
        default: () => [
          h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => openEdit(row) }, { default: () => t('common.edit') }),
          h(NButton, { text: true, size: 'tiny', type: 'error', onClick: () => remove(row) }, { default: () => t('common.delete') }),
        ],
      }),
  },
]);

async function reload() {
  loading.value = true;
  error.value = '';
  try {
    const res = await cubeApi.client.get('/api/Admin/Lov', {
      params: { pageIndex: page.pageIndex, pageSize: page.pageSize, Q: keyword.value || undefined },
    });
    const payload = (res as { data?: { data?: unknown[]; page?: { totalCount?: number } } }).data ?? {};
    const list = (payload.data ?? []) as Record<string, unknown>[];
    rows.value = list.map((row) => ({
      lovCode: String(pick(row, 'lovCode') ?? ''),
      name: String(pick(row, 'name') ?? ''),
      type: String(pick(row, 'type') ?? ''),
      valueField: String(pick(row, 'valueField') ?? ''),
      labelField: String(pick(row, 'labelField') ?? ''),
      source: String(pick(row, 'source') ?? ''),
      enabled: !!pick(row, 'enabled'),
      remark: String(pick(row, 'remark') ?? ''),
      createTime: String(pick(row, 'createTime') ?? ''),
      updateTime: String(pick(row, 'updateTime') ?? ''),
    }));
    page.totalCount = Number(payload.page?.totalCount ?? rows.value.length) || rows.value.length;
  } catch (ex) {
    rows.value = [];
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loading.value = false;
  }
}

function onPage(value: number) {
  page.pageIndex = value;
  void reload();
}

function resetForm() {
  form.lovCode = '';
  form.name = '';
  form.type = 'ENUM';
  form.valueField = '';
  form.labelField = '';
  form.enabled = true;
  form.remark = '';
  editorError.value = '';
}

function openAdd() {
  editing.value = false;
  resetForm();
  editorVisible.value = true;
}

function openEdit(row: LovRow) {
  editing.value = true;
  form.lovCode = row.lovCode;
  form.name = row.name;
  form.type = row.type || 'ENUM';
  form.valueField = row.valueField ?? '';
  form.labelField = row.labelField ?? '';
  form.enabled = row.enabled !== false;
  form.remark = row.remark ?? '';
  editorError.value = '';
  editorVisible.value = true;
}

async function save() {
  if (!form.lovCode.trim() || !form.name.trim()) {
    editorError.value = t('lov.required');
    return;
  }
  saving.value = true;
  editorError.value = '';
  try {
    const body = {
      lovCode: form.lovCode.trim(),
      name: form.name.trim(),
      type: form.type,
      valueField: form.valueField || null,
      labelField: form.labelField || null,
      enabled: form.enabled,
      remark: form.remark || null,
    };
    if (editing.value) {
      await cubeApi.client.put(`/api/Admin/Lov/${encodeURIComponent(form.lovCode)}`, { ...body, id: form.lovCode });
    } else {
      await cubeApi.client.post('/api/Admin/Lov', body);
    }
    editorVisible.value = false;
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    editorError.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    saving.value = false;
  }
}

function remove(row: LovRow) {
  dialog.warning({
    title: t('common.delete'),
    content: `${row.lovCode} · ${t('common.confirm')}?`,
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      try {
        await cubeApi.client.delete(`/api/Admin/Lov/${encodeURIComponent(row.lovCode)}`);
        message.success(t('common.success'));
        await reload();
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : t('common.failed'));
      }
    },
  });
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
</style>
