<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.userRole') }}</h2>
        <p class="page-desc">{{ t('admin.mainRole') }} + {{ t('admin.roleGroup') }} · PUT /api/Admin/User</p>
      </div>
      <n-space>
        <n-input v-model:value="keyword" :placeholder="t('admin.userSearch')" clearable style="width: 220px" @keydown.enter="reload" />
        <n-button type="primary" :loading="savingAll" :disabled="!changed.size" @click="saveAll">{{ t('admin.batchSave') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>

    <n-card size="small">
      <n-data-table
        size="small"
        :columns="columns"
        :data="users"
        :loading="loading"
        :row-key="(row: UserRow) => row.id"
        :pagination="paginationObject"
        :remote="true"
        :scroll-x="980"
        @update:page="onPage"
      />
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDataTable, NSelect, NSpace, NTag, useMessage, type DataTableColumns, type PaginationProps, type SelectOption } from 'naive-ui';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';

interface UserRow {
  id: number;
  name: string;
  displayName: string;
  departmentName: string;
  roleId: number | null;
  roleIds: number[];
  online?: boolean;
}

const router = useRouter();
const message = useMessage();

const loading = ref(false);
const savingAll = ref(false);
const error = ref('');
const keyword = ref('');
const users = ref<UserRow[]>([]);
const roles = ref<Array<{ id: number; label: string }>>([]);
const changed = reactive(new Map<number, UserRow>());
const pagination = reactive({ pageIndex: 1, pageSize: 20, totalCount: 0 });

const roleOptions = computed<SelectOption[]>(() => roles.value.map((role) => ({ label: role.label, value: role.id })));

const paginationObject = computed<PaginationProps>(() => ({
  page: pagination.pageIndex,
  pageSize: pagination.pageSize,
  itemCount: pagination.totalCount,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  prefix: () => t('common.total', pagination.totalCount),
}));

function pick(row: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (name in row) return row[name];
    const hit = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
    if (hit) return row[hit];
  }
  return undefined;
}

function toRoleIds(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number).filter(Boolean);
  const text = String(value ?? '').trim();
  if (!text) return [];
  return text
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0);
}

function markChanged(row: UserRow) {
  const original = users.value.find((item) => item.id === row.id);
  if (!original) return;
  const sameMain = Number(original.roleId ?? 0) === Number(row.roleId ?? 0);
  const sameGroup = [...original.roleIds].sort().join(',') === [...row.roleIds].sort().join(',');
  if (sameMain && sameGroup) changed.delete(row.id);
  else changed.set(row.id, row);
}

const columns = computed<DataTableColumns<UserRow>>(() => [
  {
    title: t('common.user'),
    key: 'user',
    width: 220,
    fixed: 'left',
    render: (row) =>
      h('span', { class: 'user-cell' }, [
        h('span', { class: 'user-name' }, row.displayName || row.name),
        row.online ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, { default: () => t('nav.online') }) : null,
        h('span', { class: 'caption muted mono' }, row.name),
      ]),
  },
  { title: t('common.department'), key: 'departmentName', width: 160 },
  {
    title: t('admin.mainRole'),
    key: 'roleId',
    width: 200,
    render: (row) =>
      h(NSelect, {
        value: row.roleId,
        options: roleOptions.value,
        size: 'small',
        filterable: true,
        clearable: true,
        placeholder: t('admin.selectRole'),
        onUpdateValue: (value: number | null) => {
          row.roleId = value ?? null;
          markChanged(row);
        },
      }),
  },
  {
    title: t('admin.roleGroup'),
    key: 'roleIds',
    minWidth: 260,
    render: (row) =>
      h(NSelect, {
        value: row.roleIds,
        options: roleOptions.value,
        size: 'small',
        multiple: true,
        filterable: true,
        maxTagCount: 3,
        placeholder: t('admin.roleGroup'),
        onUpdateValue: (value: number[]) => {
          row.roleIds = Array.isArray(value) ? value : [];
          markChanged(row);
        },
      }),
  },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 170,
    fixed: 'right',
    render: (row) =>
      h(NSpace, { size: 2 }, {
        default: () => [
          h(
            NButton,
            { text: true, size: 'tiny', type: 'primary', onClick: () => void saveRow(row) },
            { default: () => t('common.save') },
          ),
          h(
            NButton,
            { text: true, size: 'tiny', onClick: () => router.push({ path: '/admin/role-permission', query: { roleId: String(row.roleId ?? '') } }) },
            { default: () => t('common.view') },
          ),
        ],
      }),
  },
]);

async function loadRoles() {
  try {
    const res = await cubeApi.page.getList<Record<string, unknown>>('/Admin/Role', { pageSize: 1000 });
    const list = Array.isArray(res.data) ? res.data : [];
    roles.value = list.map((row) => ({
      id: Number(pick(row, ['id']) ?? 0),
      label: String(pick(row, ['displayName', 'name']) ?? ''),
    }));
  } catch {
    roles.value = [];
  }
}

async function reload() {
  loading.value = true;
  error.value = '';
  changed.clear();
  try {
    const res = await cubeApi.page.getList<Record<string, unknown>>('/Admin/User', {
      pageIndex: pagination.pageIndex,
      pageSize: pagination.pageSize,
      q: keyword.value || undefined,
    });
    const list = Array.isArray(res.data) ? res.data : [];
    users.value = list.map((row) => ({
      id: Number(pick(row, ['id']) ?? 0),
      name: String(pick(row, ['name']) ?? ''),
      displayName: String(pick(row, ['displayName']) ?? pick(row, ['name']) ?? ''),
      departmentName: String(pick(row, ['departmentName', 'department']) ?? '-'),
      roleId: Number(pick(row, ['roleId']) ?? 0) || null,
      roleIds: toRoleIds(pick(row, ['roleIds'])),
      online: !!pick(row, ['online']),
    }));
    pagination.totalCount = Number(res.page?.totalCount ?? users.value.length) || users.value.length;
  } catch (ex) {
    users.value = [];
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loading.value = false;
  }
}

function onPage(page: number) {
  pagination.pageIndex = page;
  void reload();
}

async function saveRow(row: UserRow) {
  try {
    await cubeApi.page.update(
      '/Admin/User',
      { id: row.id, roleId: row.roleId ?? 0, roleIds: row.roleIds.join(',') },
      row.id,
    );
    changed.delete(row.id);
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  }
}

async function saveAll() {
  if (!changed.size) return;
  savingAll.value = true;
  try {
    for (const row of changed.values()) {
      await cubeApi.page.update('/Admin/User', { id: row.id, roleId: row.roleId ?? 0, roleIds: row.roleIds.join(',') }, row.id);
    }
    changed.clear();
    message.success(t('common.success'));
    await reload();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    savingAll.value = false;
  }
}

onMounted(async () => {
  await loadRoles();
  await reload();
});
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.user-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.user-name {
  font-weight: 500;
}
</style>

