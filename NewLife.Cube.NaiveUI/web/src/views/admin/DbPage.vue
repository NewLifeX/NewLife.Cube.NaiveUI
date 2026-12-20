<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.database') }}</h2>
        <p class="page-desc">GET /api/Admin/Db · tables / entities / diff · Backup / Compact</p>
      </div>
      <n-space>
        <n-button @click="loadDatabases">{{ t('common.refresh') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>

    <n-grid :cols="'1 s:2 l:3'" :x-gap="12" :y-gap="12" responsive="screen" class="mb-3">
      <n-gi v-for="db in databases" :key="db.name">
        <n-card size="small" :class="['db-card', { active: db.name === connName }]" hoverable @click="select(db.name)">
          <div class="db-head">
            <n-icon><ServerOutline /></n-icon>
            <span class="db-name">{{ db.name }}</span>
            <n-tag size="tiny" :bordered="false">{{ db.type }}</n-tag>
          </div>
          <div class="db-meta">
            <span>{{ t('admin.tables') }} {{ db.tables }}</span>
            <span>{{ t('admin.entities') }} {{ db.entities }}</span>
            <span>{{ t('admin.backups') }} {{ db.backups ?? 0 }}</span>
          </div>
          <div class="caption muted mono">{{ db.version || db.driver || '-' }}</div>
        </n-card>
      </n-gi>
    </n-grid>

    <n-card v-if="current" size="small">
      <div class="db-toolbar">
        <span class="mono caption muted">{{ current.connStr }}</span>
        <span class="spacer" />
        <n-button size="small" :loading="acting" @click="runAction('/Admin/Db/compact')">{{ t('admin.compact') }}</n-button>
        <n-button size="small" :loading="acting" @click="runAction('/Admin/Db/Backup')">{{ t('admin.backupNow') }}</n-button>
        <n-button size="small" :loading="acting" @click="runAction('/Admin/Db/BackupAndCompress')">{{ t('admin.backupExport') }}</n-button>
        <n-button
          size="small"
          :loading="downloadingBackup"
          :disabled="downloadingBackup || downloadingSchema || acting"
          @click="backupAndDownload"
        >
          {{ t('admin.downloadBackup') }}
        </n-button>
        <n-button
          size="small"
          :loading="downloadingSchema"
          :disabled="downloadingSchema || downloadingBackup || acting"
          @click="downloadSchema"
        >
          {{ t('common.download') }} XML
        </n-button>
      </div>

      <n-tabs v-model:value="tab" type="line" @update:value="loadTab">
        <n-tab-pane name="tables" :tab="t('admin.tables')">
          <n-data-table size="small" :columns="schemaColumns" :data="tables" :loading="loadingTab" :pagination="{ pageSize: 10 }" :row-key="(row: SchemaRow) => row.tableName" />
        </n-tab-pane>
        <n-tab-pane name="entities" :tab="t('admin.entities')">
          <n-data-table size="small" :columns="schemaColumns" :data="entities" :loading="loadingTab" :pagination="{ pageSize: 10 }" :row-key="(row: SchemaRow) => row.tableName" />
        </n-tab-pane>
        <n-tab-pane name="diff" :tab="t('db.modelDiff')">
          <n-data-table size="small" :columns="diffColumns" :data="diffs" :loading="loadingTab" :pagination="{ pageSize: 10 }" :row-key="(row: DiffRow) => row.tableName" />
        </n-tab-pane>
      </n-tabs>
    </n-card>
    <n-empty v-else :description="t('common.empty')" />
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NCard, NDataTable, NEmpty, NGi, NGrid, NIcon, NSpace, NTabPane, NTabs, NTag, useMessage, type DataTableColumns } from 'naive-ui';
import { ServerOutline } from '@vicons/ionicons5';
import cubeApi from '@/api';
import { dbBackupFileName, dbSchemaFileName, getDownloadErrorMessage, resolveDownloadBlob } from '@/utils/dbDownload';
import { t } from '@/utils/i18n';

interface DbInfo {
  name: string;
  type: string;
  connStr: string;
  version?: string;
  driver?: string;
  tables?: number;
  entities?: number;
  backups?: number;
}

interface SchemaColumn {
  name: string;
  columnName: string;
  displayName: string;
  type: string;
  length?: number;
  primaryKey?: boolean;
  nullable?: boolean;
  description?: string;
}

interface SchemaRow {
  name: string;
  tableName: string;
  displayName: string;
  count?: number;
  columns?: SchemaColumn[];
}

interface DiffRow {
  name: string;
  tableName: string;
  displayName: string;
  hasEntityModel: boolean;
  extraColumns?: string[];
  xmlFragment?: string;
}

const message = useMessage();
const databases = ref<DbInfo[]>([]);
const connName = ref('');
const tab = ref<'tables' | 'entities' | 'diff'>('tables');
const tables = ref<SchemaRow[]>([]);
const entities = ref<SchemaRow[]>([]);
const diffs = ref<DiffRow[]>([]);
const loadingTab = ref(false);
const acting = ref(false);
const downloadingBackup = ref(false);
const downloadingSchema = ref(false);
const error = ref('');

const current = computed(() => databases.value.find((item) => item.name === connName.value) ?? null);

function pick(row: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (name in row) return row[name];
    const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
    if (hit) return row[hit];
  }
  return undefined;
}

const columnTableColumns = computed<DataTableColumns<SchemaColumn>>(() => [
  { title: t('db.column'), key: 'columnName', width: 180 },
  { title: t('db.displayName'), key: 'displayName', width: 160 },
  { title: t('common.type'), key: 'type', width: 140 },
  { title: t('db.length'), key: 'length', width: 80, align: 'right' },
  { title: t('db.primaryKey'), key: 'primaryKey', width: 70, align: 'center', render: (row) => (row.primaryKey ? '✓' : '') },
  { title: t('db.nullable'), key: 'nullable', width: 70, align: 'center', render: (row) => (row.nullable ? '✓' : '') },
  { title: t('common.description'), key: 'description', minWidth: 160 },
]);

const schemaColumns = computed<DataTableColumns<SchemaRow>>(() => [
  {
    type: 'expand',
    width: 40,
    renderExpand: (row) =>
      h(NDataTable, {
        size: 'small',
        columns: columnTableColumns.value,
        data: row.columns ?? [],
        pagination: false,
        maxHeight: 320,
      }),
  },
  { title: t('common.name'), key: 'name', minWidth: 180 },
  { title: t('db.tableName'), key: 'tableName', width: 200 },
  { title: t('db.rows'), key: 'count', width: 100, align: 'right' },
  { title: t('db.columns'), key: 'columns', width: 80, align: 'right', render: (row) => row.columns?.length ?? 0 },
]);

const diffColumns = computed<DataTableColumns<DiffRow>>(() => [
  {
    type: 'expand',
    width: 40,
    renderExpand: (row) => h('pre', { class: 'mono diff-xml' }, row.xmlFragment || '-'),
  },
  { title: t('common.name'), key: 'name', minWidth: 180 },
  { title: t('db.tableName'), key: 'tableName', width: 200 },
  {
    title: t('db.entityModel'),
    key: 'hasEntityModel',
    width: 100,
    render: (row) => h(NTag, { size: 'tiny', type: row.hasEntityModel ? 'success' : 'warning', bordered: false }, { default: () => (row.hasEntityModel ? t('common.yes') : t('common.no')) }),
  },
  { title: t('db.extraColumns'), key: 'extraColumns', minWidth: 220, render: (row) => (row.extraColumns ?? []).join(', ') },
]);

function normalizeSchema(list: unknown[]): SchemaRow[] {
  return (list ?? []).map((item) => {
    const row = item as Record<string, unknown>;
    return {
      name: String(pick(row, ['name']) ?? ''),
      tableName: String(pick(row, ['tableName']) ?? ''),
      displayName: String(pick(row, ['displayName']) ?? ''),
      count: Number(pick(row, ['count']) ?? 0) || 0,
      columns: ((pick(row, ['columns']) as unknown[]) ?? []).map((column) => {
        const data = column as Record<string, unknown>;
        return {
          name: String(pick(data, ['name']) ?? ''),
          columnName: String(pick(data, ['columnName']) ?? ''),
          displayName: String(pick(data, ['displayName']) ?? ''),
          type: String(pick(data, ['type']) ?? ''),
          length: Number(pick(data, ['length']) ?? 0) || undefined,
          primaryKey: !!pick(data, ['primaryKey']),
          nullable: !!pick(data, ['nullable']),
          description: String(pick(data, ['description']) ?? ''),
        };
      }),
    };
  });
}

async function loadDatabases() {
  error.value = '';
  try {
    const res = await cubeApi.client.get('/Admin/Db');
    const payload = (res as { data?: { data?: unknown[] } }).data?.data ?? [];
    databases.value = (Array.isArray(payload) ? payload : []).map((item) => {
      const row = item as Record<string, unknown>;
      return {
        name: String(pick(row, ['name']) ?? ''),
        type: String(pick(row, ['type']) ?? ''),
        connStr: String(pick(row, ['connStr']) ?? ''),
        version: String(pick(row, ['version']) ?? ''),
        driver: String(pick(row, ['driver']) ?? ''),
        tables: Number(pick(row, ['tables']) ?? 0) || 0,
        entities: Number(pick(row, ['entities']) ?? 0) || 0,
        backups: Number(pick(row, ['backups']) ?? 0) || 0,
      };
    });
    if (!connName.value && databases.value.length) connName.value = databases.value[0].name;
    await loadTab();
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  }
}

function select(name: string) {
  connName.value = name;
  void loadTab();
}

async function loadTab() {
  if (!connName.value) return;
  loadingTab.value = true;
  error.value = '';
  try {
    if (tab.value === 'diff') {
      const res = await cubeApi.client.get('/Admin/Db/diff', { params: { name: connName.value } });
      const payload = (res as { data?: { data?: unknown[] } }).data?.data ?? [];
      diffs.value = (Array.isArray(payload) ? payload : []).map((item) => {
        const row = item as Record<string, unknown>;
        return {
          name: String(pick(row, ['name']) ?? ''),
          tableName: String(pick(row, ['tableName']) ?? ''),
          displayName: String(pick(row, ['displayName']) ?? ''),
          hasEntityModel: !!pick(row, ['hasEntityModel']),
          extraColumns: ((pick(row, ['extraColumns']) as string[]) ?? []).map(String),
          xmlFragment: String(pick(row, ['xmlFragment']) ?? ''),
        };
      });
      return;
    }
    const url = tab.value === 'tables' ? '/Admin/Db/tables' : '/Admin/Db/entities';
    const res = await cubeApi.client.get(url, { params: { name: connName.value } });
    const payload = (res as { data?: { data?: unknown[] } }).data?.data ?? [];
    const data = normalizeSchema(Array.isArray(payload) ? payload : []);
    if (tab.value === 'tables') tables.value = data;
    else entities.value = data;
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loadingTab.value = false;
  }
}

async function runAction(path: string) {
  acting.value = true;
  try {
    await cubeApi.client.post(path, null, { params: { name: connName.value } });
    message.success(t('common.success'));
    await loadDatabases();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    acting.value = false;
  }
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

async function backupAndDownload() {
  if (!connName.value || downloadingBackup.value || downloadingSchema.value) return;
  const name = connName.value;
  downloadingBackup.value = true;
  try {
    const res = await cubeApi.client.get('/Admin/Db/BackupAndDownload', { params: { name }, responseType: 'blob' });
    const blob = await resolveDownloadBlob(res, t('common.invalidResponse'));
    saveBlob(blob, dbBackupFileName(name));
    message.success(t('common.success'));
  } catch (ex) {
    message.error(await getDownloadErrorMessage(ex, t('common.failed')));
  } finally {
    downloadingBackup.value = false;
  }
}

async function downloadSchema() {
  if (!connName.value || downloadingSchema.value || downloadingBackup.value) return;
  const name = connName.value;
  downloadingSchema.value = true;
  try {
    const res = await cubeApi.client.get('/Admin/Db/Download', { params: { name }, responseType: 'blob' });
    const blob = await resolveDownloadBlob(res, t('common.invalidResponse'));
    saveBlob(blob, dbSchemaFileName(name));
    message.success(t('common.success'));
  } catch (ex) {
    message.error(await getDownloadErrorMessage(ex, t('common.failed')));
  } finally {
    downloadingSchema.value = false;
  }
}

void NButton;
void NEmpty;
void NSpace;
onMounted(loadDatabases);
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.db-card {
  cursor: pointer;
}

.db-card.active {
  border-color: var(--brand);
}

.db-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.db-name {
  font-weight: 600;
}

.db-meta {
  display: flex;
  gap: 12px;
  margin: 6px 0;
  color: var(--text-3);
  font-size: 12px;
}

.db-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.spacer {
  flex: 1;
}

.diff-xml {
  max-height: 220px;
  overflow: auto;
  padding: 8px;
  background: var(--bg-fill);
  border-radius: var(--radius);
  font-size: 12px;
}
</style>
