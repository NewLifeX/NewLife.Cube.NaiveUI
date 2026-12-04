<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.notifySend') }}</h2>
        <p class="page-desc">POST /api/Admin/NotificationSend/Send · Templates · Records</p>
      </div>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>

    <n-card size="small">
      <n-tabs v-model:value="tab" type="line">
        <!-- 发送 -->
        <n-tab-pane name="send" :tab="t('admin.send')">
          <n-form :model="sendForm" label-placement="top">
            <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
              <n-gi>
                <n-form-item :label="t('common.title')" required><n-input v-model:value="sendForm.title" /></n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notify.bizId')"><n-input v-model:value="sendForm.bizId" :placeholder="t('notifySend.bizIdHint')" /></n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notify.category')">
                  <n-select v-model:value="sendForm.category" :options="categoryOptions" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notify.channel')">
                  <n-select v-model:value="sendForm.channels" multiple :options="channelOptions" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notifySend.recipients')">
                  <n-input v-model:value="sendForm.userIds" :placeholder="t('notifySend.recipientsPlaceholder')" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notifySend.scope')">
                  <n-space>
                    <n-checkbox v-model:checked="sendForm.toAdmins">{{ t('notifySend.sysAdmin') }}</n-checkbox>
                    <n-checkbox v-model:checked="sendForm.all">{{ t('notifySend.allUsers') }}</n-checkbox>
                  </n-space>
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notifySend.level')">
                  <n-select v-model:value="sendForm.level" :options="levelOptions" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('notifySend.templateCode')"><n-input v-model:value="sendForm.templateCode" :placeholder="t('common.optional')" /></n-form-item>
              </n-gi>
              <n-gi :span="2">
                <n-form-item :label="t('notifySend.content')">
                  <n-input v-model:value="sendForm.content" type="textarea" :rows="4" :placeholder="t('notifySend.templateHint')" />
                </n-form-item>
              </n-gi>
              <n-gi :span="2">
                <n-form-item :label="t('notifySend.link')"><n-input v-model:value="sendForm.link" :placeholder="t('notifySend.linkPlaceholder')" /></n-form-item>
              </n-gi>
            </n-grid>
            <n-space>
              <n-button type="primary" :loading="sending" @click="send">{{ t('admin.send') }}</n-button>
              <n-button @click="resetForm">{{ t('common.reset') }}</n-button>
            </n-space>
          </n-form>
        </n-tab-pane>

        <!-- 模板 -->
        <n-tab-pane name="templates" :tab="t('admin.templates')">
          <n-space justify="end" class="mb-2">
            <n-button size="small" type="primary" @click="openTemplate">{{ t('common.add') }}</n-button>
          </n-space>
          <n-data-table size="small" :columns="templateColumns" :data="templates" :loading="loadingTemplates" :pagination="false" :row-key="(row: Record<string, unknown>) => String(row.code ?? row.Code ?? '')" />
        </n-tab-pane>

        <!-- 记录 -->
        <n-tab-pane name="records" :tab="t('admin.records')">
          <n-data-table size="small" :columns="recordColumns" :data="records" :loading="loadingRecords" :pagination="recordPagination" :remote="true" :scroll-x="1100" :row-key="(row: Record<string, unknown>) => Number(row.id ?? row.Id ?? 0)" @update:page="loadRecords" />
        </n-tab-pane>
      </n-tabs>
    </n-card>

    <n-modal v-model:show="templateVisible" preset="card" :title="t('admin.templates')" style="width: 620px; max-width: 96vw">
      <n-form :model="tplForm" label-placement="top">
        <n-grid :cols="'1 s:2'" :x-gap="12" responsive="screen">
          <n-gi><n-form-item :label="t('notifySend.code')" required><n-input v-model:value="tplForm.code" /></n-form-item></n-gi>
          <n-gi><n-form-item :label="t('common.title')"><n-input v-model:value="tplForm.title" /></n-form-item></n-gi>
          <n-gi :span="2"><n-form-item :label="t('notifySend.inAppContent')"><n-input v-model:value="tplForm.content" type="textarea" :rows="3" /></n-form-item></n-gi>
          <n-gi :span="2"><n-form-item :label="t('notifySend.smsContent')"><n-input v-model:value="tplForm.smsContent" type="textarea" :rows="2" /></n-form-item></n-gi>
          <n-gi :span="2"><n-form-item :label="t('notifySend.pushContent')"><n-input v-model:value="tplForm.pushContent" type="textarea" :rows="2" /></n-form-item></n-gi>
          <n-gi><n-form-item :label="t('notifySend.link')"><n-input v-model:value="tplForm.link" /></n-form-item></n-gi>
          <n-gi><n-form-item :label="t('notifySend.defaultChannel')"><n-input v-model:value="tplForm.channels" placeholder="InApp,Mail" /></n-form-item></n-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="templateVisible = false">{{ t('common.cancel') }}</n-button>
          <n-button type="primary" :loading="savingTemplate" @click="saveTemplate">{{ t('common.save') }}</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, h, reactive, ref, watch } from 'vue';
import {
  NButton, NCard, NCheckbox, NDataTable, NForm, NFormItem, NGi, NGrid, NInput, NModal, NSelect, NSpace,
  NTabPane, NTabs, NTag, useDialog, useMessage, type DataTableColumns, type PaginationProps,
} from 'naive-ui';
import cubeApi from '@/api';
import { NOTIFY_CATEGORIES, NOTIFY_CHANNELS, categoryLabel, channelLabel } from '@/utils/notify';
import { t } from '@/utils/i18n';

const message = useMessage();
const dialog = useDialog();

const tab = ref<'send' | 'templates' | 'records'>('send');
const sending = ref(false);
const error = ref('');

interface SendForm {
  title: string;
  bizId: string;
  category: string;
  level: string;
  channels: string[];
  userIds: string;
  toAdmins: boolean;
  all: boolean;
  templateCode: string;
  content: string;
  link: string;
}

const sendForm = ref<SendForm>({
  title: '',
  bizId: '',
  category: 'Business',
  level: 'Info',
  channels: ['InApp'],
  userIds: '',
  toAdmins: false,
  all: false,
  templateCode: '',
  content: '',
  link: '',
});

const categoryOptions = NOTIFY_CATEGORIES.map((value) => ({ label: categoryLabel(value), value }));
const channelOptions = NOTIFY_CHANNELS.map((value) => ({ label: channelLabel(value), value }));
const levelOptions = ['Info', 'Success', 'Warning', 'Error', 'Urgent'].map((value) => ({ label: value, value }));

function resetForm() {
  sendForm.value.title = '';
  sendForm.value.bizId = '';
  sendForm.value.category = 'Business';
  sendForm.value.level = 'Info';
  sendForm.value.channels = ['InApp'];
  sendForm.value.userIds = '';
  sendForm.value.toAdmins = false;
  sendForm.value.all = false;
  sendForm.value.templateCode = '';
  sendForm.value.content = '';
  sendForm.value.link = '';
}

async function send() {
  if (!sendForm.value.title.trim()) {
    message.warning(t('notifySend.titleRequired'));
    return;
  }
  const userIds = sendForm.value.userIds
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0);
  sending.value = true;
  error.value = '';
  try {
    const res = await cubeApi.client.post('/Admin/NotificationSend/Send', {
      Title: sendForm.value.title,
      BizId: sendForm.value.bizId || null,
      Category: sendForm.value.category,
      Level: sendForm.value.level,
      Channels: sendForm.value.channels,
      UserIds: userIds.length ? userIds : null,
      ToAdmins: sendForm.value.toAdmins,
      All: sendForm.value.all,
      TemplateCode: sendForm.value.templateCode || null,
      Content: sendForm.value.content || null,
      Link: sendForm.value.link || null,
    });
    const data = (res as { data?: { data?: unknown } }).data?.data;
    dialog.success({ title: t('common.success'), content: JSON.stringify(data, null, 2), positiveText: t('common.ok') });
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    sending.value = false;
  }
}

// ── 模板 ──
const templates = ref<Record<string, unknown>[]>([]);
const loadingTemplates = ref(false);
const templateVisible = ref(false);
const savingTemplate = ref(false);
interface TemplateForm {
  code: string;
  title: string;
  content: string;
  smsContent: string;
  pushContent: string;
  link: string;
  channels: string;
}

const tplForm = ref<TemplateForm>({ code: '', title: '', content: '', smsContent: '', pushContent: '', link: '', channels: '' });

const templateColumns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  { title: t('notifySend.code'), key: 'code', width: 160 },
  { title: t('common.title'), key: 'title', minWidth: 160 },
  { title: t('notify.channel'), key: 'channels', width: 140 },
  { title: t('notifySend.linkColumn'), key: 'link', minWidth: 160 },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 130,
    render: (row) =>
      h(NSpace, { size: 2 }, {
        default: () => [
          h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => editTemplate(row) }, { default: () => t('common.edit') }),
          h(NButton, { text: true, size: 'tiny', type: 'error', onClick: () => removeTemplate(row) }, { default: () => t('common.delete') }),
        ],
      }),
  },
]);

function pick(row: Record<string, unknown>, name: string): unknown {
  if (name in row) return row[name];
  const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
  return hit ? row[hit] : undefined;
}

async function loadTemplates() {
  loadingTemplates.value = true;
  try {
    const res = await cubeApi.client.get('/Admin/NotificationSend/Templates');
    const payload = (res as { data?: { data?: unknown[] } }).data?.data ?? [];
    templates.value = (Array.isArray(payload) ? payload : []) as Record<string, unknown>[];
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    loadingTemplates.value = false;
  }
}

function openTemplate() {
  Object.assign(tplForm.value, { code: '', title: '', content: '', smsContent: '', pushContent: '', link: '', channels: '' });
  templateVisible.value = true;
}

function editTemplate(row: Record<string, unknown>) {
  Object.assign(tplForm.value, {
    code: String(pick(row, 'code') ?? ''),
    title: String(pick(row, 'title') ?? ''),
    content: String(pick(row, 'content') ?? ''),
    smsContent: String(pick(row, 'smsContent') ?? ''),
    pushContent: String(pick(row, 'pushContent') ?? ''),
    link: String(pick(row, 'link') ?? ''),
    channels: String(pick(row, 'channels') ?? ''),
  });
  templateVisible.value = true;
}

async function saveTemplate() {
  if (!tplForm.value.code.trim()) {
    message.warning(t('notifySend.templateRequired'));
    return;
  }
  savingTemplate.value = true;
  try {
    await cubeApi.client.post('/Admin/NotificationSend/SaveTemplate', {
      Code: tplForm.value.code,
      Title: tplForm.value.title,
      Content: tplForm.value.content,
      SmsContent: tplForm.value.smsContent,
      PushContent: tplForm.value.pushContent,
      Link: tplForm.value.link,
      Channels: tplForm.value.channels,
    });
    templateVisible.value = false;
    message.success(t('common.success'));
    await loadTemplates();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    savingTemplate.value = false;
  }
}

function removeTemplate(row: Record<string, unknown>) {
  const code = String(pick(row, 'code') ?? '');
  dialog.warning({
    title: t('common.delete'),
    content: `${code} · ${t('common.confirm')}?`,
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      try {
        await cubeApi.client.post('/Admin/NotificationSend/DeleteTemplate', null, { params: { code } });
        message.success(t('common.success'));
        await loadTemplates();
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : t('common.failed'));
      }
    },
  });
}

// ── 记录 ──
const records = ref<Record<string, unknown>[]>([]);
const loadingRecords = ref(false);
const recordPage = reactive({ pageIndex: 1, pageSize: 20, totalCount: 0 });
const recordPagination = computed<PaginationProps>(() => ({
  page: recordPage.pageIndex,
  pageSize: recordPage.pageSize,
  itemCount: recordPage.totalCount,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  prefix: () => t('common.total', recordPage.totalCount),
}));

const recordColumns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  { title: t('notifySend.id'), key: 'id', width: 90 },
  { title: t('notify.bizId'), key: 'bizId', width: 150 },
  { title: t('notify.channel'), key: 'channel', width: 90 },
  { title: t('common.title'), key: 'title', minWidth: 180 },
  {
    title: t('common.status'),
    key: 'success',
    width: 100,
    render: (row) =>
      h(NTag, { size: 'tiny', bordered: false, type: pick(row, 'success') ? 'success' : 'error' }, {
        default: () => (pick(row, 'success') ? t('common.statusSuccess') : t('common.statusFailed')),
      }),
  },
  { title: t('notify.read'), key: 'read', width: 70, render: (row) => (pick(row, 'read') ? '✓' : '') },
  { title: t('notifySend.attempts'), key: 'attempts', width: 70, align: 'right' },
  { title: t('notifySend.result'), key: 'result', minWidth: 200 },
  { title: t('common.time'), key: 'createTime', width: 170 },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 90,
    fixed: 'right',
    render: (row) =>
      String(pick(row, 'channel') ?? '').toLowerCase() === 'inapp'
        ? null
        : h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => retry(row) }, { default: () => t('admin.retrySend') }),
  },
]);

async function loadRecords() {
  loadingRecords.value = true;
  try {
    const res = await cubeApi.client.get('/Admin/NotificationSend/Records', {
      params: { pageIndex: recordPage.pageIndex, pageSize: recordPage.pageSize },
    });
    const payload = (res as { data?: { data?: Record<string, unknown> } }).data?.data ?? {};
    records.value = ((payload.items as unknown[]) ?? []) as Record<string, unknown>[];
    recordPage.totalCount = Number(payload.totalCount ?? records.value.length) || records.value.length;
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    loadingRecords.value = false;
  }
}

async function retry(row: Record<string, unknown>) {
  try {
    await cubeApi.client.post('/Admin/NotificationSend/Retry', null, { params: { id: pick(row, 'id') } });
    message.success(t('common.success'));
    await loadRecords();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

watch(tab, (value) => {
  if (value === 'templates') void loadTemplates();
  if (value === 'records') void loadRecords();
});

</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-2 {
  margin-bottom: 8px;
}

.mb-3 {
  margin-bottom: 12px;
}
</style>




