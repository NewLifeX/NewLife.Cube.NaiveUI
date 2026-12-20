<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.userRole') }}</h2>
        <p class="page-desc">{{ t('admin.mainRole') }} + {{ t('admin.roleGroup') }} · PUT /api/Admin/User</p>
      </div>
      <n-space>
        <n-input v-model:value="keyword" :placeholder="t('admin.userSearch')" clearable style="width: 220px" @keydown.enter="reload" />
        <n-button type="primary" :loading="savingAll" :disabled="!changed.size || loading || savingAll || savingIds.size > 0" @click="saveAll">
          {{ t('admin.batchSave') }}
        </n-button>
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
import {
  buildRoleBaselines,
  commitRoleSelection,
  isRoleSelectionDirty,
  normalizeRoleIds,
  reconcileRoleDirty,
  roleSelectionSnapshot,
  type RoleSelection,
} from '@/utils/userRoleDraft';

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
const baselines = new Map<number, RoleSelection>();
const savingIds = reactive(new Set<number>());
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

function markChanged(row: UserRow) {
  reconcileRoleDirty(changed, row, baselines);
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
            {
              text: true,
              size: 'tiny',
              type: 'primary',
              loading: savingIds.has(row.id),
              disabled: !changed.has(row.id) || savingIds.has(row.id) || savingAll.value || loading.value,
              onClick: () => void saveRow(row),
            },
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
      roleIds: normalizeRoleIds(pick(row, ['roleIds'])),
      online: !!pick(row, ['online']),
    }));
    pagination.totalCount = Number(res.page?.totalCount ?? users.value.length) || users.value.length;
    baselines.clear();
    for (const [id, selection] of buildRoleBaselines(users.value)) baselines.set(id, selection);
    changed.clear();
  } catch (ex) {
    users.value = [];
    baselines.clear();
    changed.clear();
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
  if (loading.value || savingAll.value || savingIds.has(row.id)) return;
  const submitted = roleSelectionSnapshot(row);
  if (!isRoleSelectionDirty(row, baselines.get(row.id))) {
    changed.delete(row.id);
    return;
  }
  savingIds.add(row.id);
  try {
    await cubeApi.page.update(
      '/Admin/User',
      { id: row.id, roleId: submitted.roleId ?? 0, roleIds: submitted.roleIds.join(',') },
      row.id,
    );
    commitRoleSelection(baselines, changed, users.value, row.id, submitted);
    message.success(t('common.success'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    savingIds.delete(row.id);
  }
}

async function saveAll() {
  if (!changed.size || savingAll.value || loading.value) return;
  savingAll.value = true;
  const ids = [...changed.keys()];
  let succeeded = 0;
  try {
    for (const id of ids) {
      if (savingIds.has(id)) continue;
      const row = users.value.find((item) => item.id === id);
      if (!row) {
        changed.delete(id);
        continue;
      }
      const submitted = roleSelectionSnapshot(row);
      if (!isRoleSelectionDirty(row, baselines.get(id))) {
        changed.delete(id);
        continue;
      }
      savingIds.add(id);
      try {
        await cubeApi.page.update(
          '/Admin/User',
          { id, roleId: submitted.roleId ?? 0, roleIds: submitted.roleIds.join(',') },
          id,
        );
        commitRoleSelection(baselines, changed, users.value, id, submitted);
        succeeded += 1;
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : t('common.failed'));
      } finally {
        savingIds.delete(id);
      }
    }
    if (succeeded > 0) message.success(t('common.success'));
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

