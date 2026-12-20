<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.fileManager') }}</h2>
        <p class="page-desc">{{ t('admin.fileManagerHint') }}</p>
      </div>
      <n-space>
        <n-button @click="reload">{{ t('common.refresh') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="disabled" type="warning" :bordered="false" class="mb-3">
      {{ t('admin.fileManagerDisabled') }}
      <n-button text type="primary" size="tiny" class="ml-2" @click="router.push('/admin/settings')">{{ t('admin.settings') }}</n-button>
    </n-alert>

    <template v-else>
      <n-alert v-if="error" type="error" :bordered="false" class="mb-3">
        {{ error }}
        <n-button text type="primary" size="tiny" class="ml-2" @click="reload">{{ t('common.retry') }}</n-button>
      </n-alert>

      <n-card size="small">
        <div class="file-toolbar">
          <n-button size="small" type="primary" :disabled="disabled" @click="chooseUpload">
            <template #icon><n-icon><CloudUploadOutline /></n-icon></template>
            {{ t('admin.upload') }}
          </n-button>
          <n-button size="small" @click="openMkdir">
            <template #icon><n-icon><FolderOutline /></n-icon></template>
            {{ t('admin.newFolder') }}
          </n-button>
          <n-button size="small" :disabled="!selected.length" @click="downloadSelected">
            <template #icon><n-icon><DownloadOutline /></n-icon></template>
            {{ t('common.download') }}
          </n-button>
          <n-button size="small" :disabled="!compressibleSelected.length" @click="compressSelected">{{ t('admin.compress') }}</n-button>
          <n-button size="small" :disabled="!decompressTarget" @click="decompressSelected">{{ t('admin.decompress') }}</n-button>
          <n-button size="small" :disabled="!selected.length" @click="copySelected">{{ t('admin.copy') }}</n-button>
          <n-button size="small" :disabled="!selected.length" @click="openMove">{{ t('admin.move') }}</n-button>
          <n-button size="small" :disabled="!clipboardCount" @click="paste">{{ t('admin.paste') }}</n-button>
          <n-button size="small" :disabled="!clipboardCount" @click="clearClipboard">{{ t('admin.clearClipboard') }}</n-button>
          <n-button size="small" type="error" :disabled="!selected.length" @click="removeSelected">{{ t('common.delete') }}</n-button>
          <span class="caption muted">{{ t('admin.clipboard', clipboardCount) }}</span>
          <input ref="uploadInput" type="file" class="hidden-input" @change="onUploadFile" />
        </div>

        <div class="file-path">
          <n-button text size="tiny" @click="goPath('')">{{ t('admin.folder') }} /</n-button>
          <template v-for="(part, index) in pathParts" :key="index">
            <span class="sep">/</span>
            <n-button text size="tiny" @click="goPath(pathParts.slice(0, index + 1).join('/'))">{{ part }}</n-button>
          </template>
          <span class="path-spacer" />
          <n-input v-model:value="keyword" size="small" :placeholder="t('list.keywordPlaceholder')" clearable style="width: 180px" />
        </div>

        <n-data-table
          size="small"
          :columns="columns"
          :data="filtered"
          :loading="loading"
          :row-key="(row: FileRow) => row.fullName || row.name"
          :checked-row-keys="selectedKeys"
          :pagination="false"
          :scroll-x="760"
          @update:checked-row-keys="onSelect"
        >
          <template #empty>
            <n-empty :description="t('admin.folderEmpty')" size="small">
              <template #extra>
                <n-button size="small" @click="chooseUpload">{{ t('admin.upload') }}</n-button>
              </template>
            </n-empty>
          </template>
        </n-data-table>
        <div class="file-foot caption muted">
          {{ t('admin.folderCounts', folderCount, fileCount) }} · {{ currentPath || '/' }}
        </div>
      </n-card>

      <n-modal v-model:show="moveVisible" preset="card" :title="t('admin.moveTo')" style="width: 460px; max-width: 96vw">
        <n-space vertical :size="10">
          <div class="caption muted">{{ t('admin.moveHint') }}</div>
          <n-input v-model:value="moveTarget" :placeholder="t('admin.moveTarget')" clearable />
        </n-space>
        <template #footer>
          <n-space justify="end">
            <n-button @click="moveVisible = false">{{ t('common.cancel') }}</n-button>
            <n-button type="primary" :loading="moving" @click="confirmMove">{{ t('admin.move') }}</n-button>
          </n-space>
        </template>
      </n-modal>

      <n-modal
        v-model:show="nameVisible"
        preset="card"
        :title="nameMode === 'mkdir' ? t('admin.newFolder') : t('admin.rename')"
        style="width: 460px; max-width: 96vw"
      >
        <n-space vertical :size="10">
          <div class="caption muted">
            {{ nameMode === 'mkdir' ? t('admin.newFolderHint') : t('admin.renameHint') }}
          </div>
          <n-input
            v-model:value="nameValue"
            :placeholder="t('admin.namePlaceholder')"
            :status="nameError ? 'error' : undefined"
            autofocus
            @keyup.enter="submitName"
            @update:value="nameError = ''"
          />
          <div v-if="nameError" class="name-error">{{ nameError }}</div>
        </n-space>
        <template #footer>
          <n-space justify="end">
            <n-button @click="nameVisible = false">{{ t('common.cancel') }}</n-button>
            <n-button type="primary" :loading="nameBusy" @click="submitName">{{ t('common.confirm') }}</n-button>
          </n-space>
        </template>
      </n-modal>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  NAlert, NButton, NCard, NDataTable, NEmpty, NIcon, NInput, NModal, NSpace, useDialog, useMessage,
  type DataTableColumns, type DataTableRowKey,
} from 'naive-ui';
import { CloudUploadOutline, DownloadOutline, FolderOutline } from '@vicons/ionicons5';
import cubeApi from '@/api';
import { validateEntryName } from '@/utils/fileEntry';
import { canCompressEntry, canDecompressEntry } from '@/utils/fileArchive';
import { t } from '@/utils/i18n';

interface FileRow {
  name: string;
  fullName: string;
  raw: string;
  directory: boolean;
  size?: string;
  lastWrite?: string;
}

const router = useRouter();
const message = useMessage();
const dialog = useDialog();

const loading = ref(false);
const error = ref('');
const disabled = ref(false);
const currentPath = ref('');
const keyword = ref('');
const rows = ref<FileRow[]>([]);
const selectedKeys = ref<DataTableRowKey[]>([]);
const uploadInput = ref<HTMLInputElement | null>(null);
const clipboardCount = ref(0);
const moveVisible = ref(false);
const moveTarget = ref('');
const moving = ref(false);
const nameVisible = ref(false);
const nameMode = ref<'mkdir' | 'rename'>('mkdir');
const nameValue = ref('');
const nameError = ref('');
const nameBusy = ref(false);
const nameTarget = ref<FileRow | null>(null);

const pathParts = computed(() => currentPath.value.split('/').filter(Boolean));
const folderCount = computed(() => rows.value.filter((row) => row.name !== '../' && row.directory).length);
const fileCount = computed(() => rows.value.filter((row) => row.name !== '../' && !row.directory).length);
const selected = computed(() => rows.value.filter((row) => selectedKeys.value.includes(row.fullName || row.name) && row.name !== '../'));
const compressibleSelected = computed(() => selected.value.filter((row) => canCompressEntry(row)));
const decompressTarget = computed(() => {
  const row = selected.value.length === 1 ? selected.value[0] : undefined;
  return row && canDecompressEntry(row) ? row : null;
});
const filtered = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  if (!text) return rows.value;
  return rows.value.filter((row) => row.name.toLowerCase().includes(text));
});

function pick(row: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (name in row) return row[name];
    const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
    if (hit) return row[hit];
  }
  return undefined;
}

async function checkEnabled() {
  try {
    const res = await cubeApi.page.getList<Record<string, unknown>>('/Admin/Cube', {});
    const data = (res.data ?? {}) as unknown as Record<string, unknown>;
    if (pick(data, ['enableFileManager']) === false) disabled.value = true;
  } catch {
    /* 无权限读取配置时不阻塞；服务端会再次校验 */
  }
}

async function reload() {
  loading.value = true;
  error.value = '';
  selectedKeys.value = [];
  try {
    const res = await cubeApi.client.get('/Admin/File', { params: { r: currentPath.value || undefined } });
    const payload = (res as { data?: { data?: unknown[] } }).data?.data ?? [];
    rows.value = (Array.isArray(payload) ? payload : []).map((item) => {
      const row = item as Record<string, unknown>;
      return {
        name: String(pick(row, ['name']) ?? ''),
        fullName: String(pick(row, ['fullName']) ?? ''),
        raw: String(pick(row, ['raw']) ?? ''),
        directory: !!pick(row, ['directory']),
        size: String(pick(row, ['size']) ?? ''),
        lastWrite: String(pick(row, ['lastWrite']) ?? ''),
      };
    });
  } catch (ex) {
    rows.value = [];
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loading.value = false;
  }
}

function onSelect(keys: DataTableRowKey[]) {
  selectedKeys.value = keys;
}

function goPath(path: string) {
  currentPath.value = path;
  keyword.value = '';
  void reload();
}

function openFolder(row: FileRow) {
  if (row.name === '../') {
    const parts = pathParts.value.slice(0, -1);
    goPath(parts.join('/'));
    return;
  }
  if (row.directory) goPath(row.fullName.replace(/^\/+/, ''));
  else download(row);
}

function chooseUpload() {
  uploadInput.value?.click();
}

async function onUploadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  try {
    await cubeApi.client.post('/Admin/File/Upload', form, {
      params: { r: currentPath.value || undefined },
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function download(row: FileRow) {
  try {
    const res = await cubeApi.client.post('/Admin/File/Download', null, {
      params: { r: row.fullName },
      responseType: 'blob',
    });
    const payload = res as unknown as { data?: unknown };
    const blob = res instanceof Blob ? res : payload?.data instanceof Blob ? payload.data : null;
    if (!blob) throw new Error(t('common.failed'));
    saveBlob(blob, row.name);
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function downloadSelected() {
  for (const row of selected.value) {
    if (!row.directory) await download(row);
  }
}

async function action(path: string, row?: FileRow, params?: Record<string, unknown>) {
  try {
    await cubeApi.client.post(path, null, { params: { r: row?.fullName, ...params } });
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function compressSelected() {
  for (const row of compressibleSelected.value) await action('/Admin/File/Compress', row);
}

async function decompressSelected() {
  const row = decompressTarget.value;
  if (row) await action('/Admin/File/Decompress', row);
}

async function copySelected() {
  for (const row of selected.value) {
    try {
      await cubeApi.client.post('/Admin/File/Copy', null, { params: { r: currentPath.value, f: row.fullName } });
      clipboardCount.value += 1;
    } catch (ex) {
      message.error(ex instanceof Error ? ex.message : t('common.failed'));
    }
  }
  if (clipboardCount.value) message.success(t('common.success'));
}

async function paste() {
  try {
    await cubeApi.client.post('/Admin/File/Paste', null, { params: { r: currentPath.value } });
    clipboardCount.value = 0;
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

function openMove() {
  moveTarget.value = currentPath.value;
  moveVisible.value = true;
}

async function confirmMove() {
  if (!selected.value.length) return;
  const target = moveTarget.value.trim().replace(/^\/+|\/+$/g, '');
  if (target === currentPath.value) {
    message.warning(t('admin.moveSame'));
    return;
  }
  if (selected.value.some((row) => row.directory && (target === row.fullName || target.startsWith(`${row.fullName}/`)))) {
    message.warning(t('admin.moveIntoChild'));
    return;
  }

  moving.value = true;
  try {
    await cubeApi.client.post('/Admin/File/ClearClipboard', null, { params: { r: currentPath.value } });
    for (const row of selected.value) {
      await cubeApi.client.post('/Admin/File/Copy', null, { params: { r: currentPath.value, f: row.fullName } });
    }
    await cubeApi.client.post('/Admin/File/Move', null, { params: { r: target || undefined } });
    clipboardCount.value = 0;
    moveVisible.value = false;
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    moving.value = false;
  }
}

async function clearClipboard() {
  try {
    await cubeApi.client.post('/Admin/File/ClearClipboard', null, { params: { r: currentPath.value } });
    clipboardCount.value = 0;
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

function openMkdir() {
  nameMode.value = 'mkdir';
  nameTarget.value = null;
  nameValue.value = '';
  nameError.value = '';
  nameVisible.value = true;
}

function openRename(row: FileRow) {
  if (row.name === '../') return;
  nameMode.value = 'rename';
  nameTarget.value = row;
  nameValue.value = row.name;
  nameError.value = '';
  nameVisible.value = true;
}

function checkName() {
  const code = validateEntryName(nameValue.value);
  nameError.value = code === 'empty' ? t('admin.nameRequired') : code === 'invalid' ? t('admin.nameInvalid') : '';
  return !code;
}

async function submitName() {
  if (!checkName()) return;

  nameBusy.value = true;
  try {
    const form = new FormData();
    const parent = nameMode.value === 'mkdir' ? currentPath.value : nameTarget.value?.fullName ?? '';
    form.append('r', parent);
    form.append('name', nameValue.value.trim());
    await cubeApi.client.post(`/Admin/File/${nameMode.value === 'mkdir' ? 'Mkdir' : 'Rename'}`, form, {
      params: { r: parent, name: nameValue.value.trim() },
    });
    message.success(t('common.success'));
    nameVisible.value = false;
    await reload();
  } catch (ex) {
    nameError.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    nameBusy.value = false;
  }
}

function removeSelected() {
  if (!selected.value.length) return;
  dialog.warning({
    title: t('common.delete'),
    content: `${t('common.selected', selected.value.length)} · ${t('common.confirm')}?`,
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      for (const row of selected.value) await action('/Admin/File/Delete', row);
    },
  });
}

function confirmDelete(row: FileRow) {
  dialog.warning({
    title: t('common.delete'),
    content: `${row.name} · ${t('common.confirm')}?`,
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    onPositiveClick: () => action('/Admin/File/Delete', row),
  });
}

const columns = computed<DataTableColumns<FileRow>>(() => [
  { type: 'selection' },
  {
    title: t('common.name'),
    key: 'name',
    minWidth: 280,
    render: (row) =>
      h('span', { class: 'file-name' }, [
        h(NIcon, { component: FolderOutline, class: row.directory ? 'folder-icon' : 'file-icon' }),
        row.name === '../'
          ? h(NButton, { text: true, size: 'tiny', onClick: () => openFolder(row) }, { default: () => row.name })
          : h(NButton, { text: true, size: 'tiny', onClick: () => openFolder(row) }, { default: () => row.name }),
      ]),
  },
  { title: t('admin.size'), key: 'size', width: 100, align: 'right' },
  { title: t('admin.modified'), key: 'lastWrite', width: 170 },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 220,
    render: (row) => {
      if (row.name === '../') {
        const open = h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => openFolder(row) }, { default: () => t('admin.open') });
        return h(NSpace, { size: 2 }, { default: () => [open] });
      }
      const actions = [
        row.directory
          ? h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => openFolder(row) }, { default: () => t('admin.open') })
          : h(NButton, { text: true, size: 'tiny', type: 'primary', onClick: () => void download(row) }, { default: () => t('common.download') }),
        h(NButton, { text: true, size: 'tiny', onClick: () => openRename(row) }, { default: () => t('admin.rename') }),
        ...(canCompressEntry(row)
          ? [h(NButton, { text: true, size: 'tiny', onClick: () => void action('/Admin/File/Compress', row) }, { default: () => t('admin.compress') })]
          : []),
        ...(canDecompressEntry(row)
          ? [h(NButton, { text: true, size: 'tiny', onClick: () => void action('/Admin/File/Decompress', row) }, { default: () => t('admin.decompress') })]
          : []),
        h(NButton, { text: true, size: 'tiny', type: 'error', onClick: () => confirmDelete(row) }, { default: () => t('common.delete') }),
      ];
      return h(NSpace, { size: 2 }, { default: () => actions });
    },
  },
]);

onMounted(async () => {
  await checkEnabled();
  if (!disabled.value) await reload();
});
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.ml-2 {
  margin-inline-start: 8px;
}

.file-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.file-path {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
  margin-bottom: 8px;
}

.sep {
  color: var(--text-4);
}

.path-spacer {
  flex: 1;
}

.file-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.folder-icon {
  color: var(--warning);
}

.file-icon {
  color: var(--text-3);
}

.file-foot {
  margin-top: 8px;
}

.name-error {
  color: var(--danger);
  font-size: 12px;
}
</style>
