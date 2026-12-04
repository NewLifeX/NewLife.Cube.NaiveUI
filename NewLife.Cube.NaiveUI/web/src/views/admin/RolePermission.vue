<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.permissionTree') }}</h2>
        <p class="page-desc">
          {{ t('admin.permissionPreview') }} · <span class="mono">{{ t('admin.permissionBitHint') }}</span> ·
          <span class="mono">1#3,2#8,7#31</span>
        </p>
      </div>
      <n-space>
        <n-select
          v-model:value="roleId"
          :options="roleOptions"
          :placeholder="t('admin.selectRole')"
          :loading="loadingRoles"
          style="width: 200px"
          filterable
          @update:value="loadTree"
        />
        <n-button @click="expandAll">{{ t('admin.expandAll') }}</n-button>
        <n-button @click="collapseAll">{{ t('admin.collapseAll') }}</n-button>
        <n-button type="primary" :loading="saving" :disabled="!roleId" @click="savePermission">
          {{ t('admin.savePermission') }}
        </n-button>
      </n-space>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>
    <n-alert v-else-if="!roleId && !loadingRoles" type="info" :bordered="false" class="mb-3">
      {{ t('admin.selectRole') }}
    </n-alert>

    <n-card size="small">
      <div class="perm-head">
        <n-tag type="success" :bordered="false">{{ t('admin.granted', grantedCount) }}</n-tag>
        <n-tag :bordered="false">{{ t('admin.totalBits', totalBits) }}</n-tag>
        <span class="caption muted">
          {{ t('admin.expandAll') }} / {{ t('admin.collapseAll') }} ·
          {{ rows.length }} {{ t('admin.menuLabel') }}
        </span>
      </div>
      <n-data-table
        size="small"
        :columns="columns"
        :data="rows"
        :loading="loadingTree"
        :row-key="(row: PermRow) => row.id"
        :scroll-x="880"
        :pagination="false"
        :bordered="false"
      />
      <div class="perm-preview">
        <span class="caption muted">{{ t('admin.permissionPreview') }}</span>
        <span class="mono preview-text">{{ permissionString || '-' }}</span>
        <n-button size="tiny" text type="primary" :disabled="!permissionString" @click="copyPermission">{{ t('common.copy') }}</n-button>
      </div>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { NButton, NCheckbox, NDataTable, NIcon, NTag, useMessage, type DataTableColumns } from 'naive-ui';
import { ChevronForwardOutline, ChevronDownOutline } from '@vicons/ionicons5';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';

interface PermFlag {
  value: number;
  name: string;
}

interface PermNode {
  id: number;
  name: string;
  displayName: string;
  flags: PermFlag[];
  granted: number;
  children: PermNode[];
}

interface PermRow {
  id: number;
  name: string;
  displayName: string;
  flags: PermFlag[];
  granted: number;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
  node: PermNode;
}

const route = useRoute();
const message = useMessage();

const roles = ref<Array<{ id: number; name: string; displayName?: string }>>([]);
const roleId = ref<number | null>(null);
const loadingRoles = ref(false);
const loadingTree = ref(false);
const saving = ref(false);
const error = ref('');
const tree = ref<PermNode[]>([]);
const collapsed = ref<Set<number>>(new Set());

const roleOptions = computed(() => roles.value.map((role) => ({ label: role.displayName || role.name, value: role.id })));

const flagColumns = computed(() => {
  const map = new Map<number, string>();
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      for (const flag of node.flags ?? []) map.set(flag.value, flag.name);
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([value, name]) => ({ value, name }));
});

const rows = computed<PermRow[]>(() => {
  const result: PermRow[] = [];
  const walk = (nodes: PermNode[], depth: number) => {
    for (const node of nodes) {
      const isCollapsed = collapsed.value.has(node.id);
      result.push({
        id: node.id,
        name: node.name,
        displayName: node.displayName || node.name,
        flags: node.flags ?? [],
        granted: node.granted ?? 0,
        depth,
        hasChildren: !!node.children?.length,
        collapsed: isCollapsed,
        node,
      });
      if (node.children?.length && !isCollapsed) walk(node.children, depth + 1);
    }
  };
  walk(tree.value, 0);
  return result;
});

const totalBits = computed(() => {
  let count = 0;
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      count += (node.flags ?? []).length;
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  return count;
});

const grantedCount = computed(() => {
  let count = 0;
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      count += (node.flags ?? []).filter((flag) => hasBit(node, flag.value)).length;
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  return count;
});

const permissionString = computed(() => {
  const parts: string[] = [];
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      if (node.granted) parts.push(`${node.id}#${node.granted}`);
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  return parts.join(',');
});

function hasBit(node: PermNode, bit: number): boolean {
  return ((node.granted ?? 0) & bit) === bit;
}

function subtree(node: PermNode): PermNode[] {
  const result: PermNode[] = [node];
  for (const child of node.children ?? []) result.push(...subtree(child));
  return result;
}

function stateOf(row: PermRow, flag: number) {
  const nodes = subtree(row.node).filter((node) => (node.flags ?? []).some((item) => item.value === flag));
  if (!nodes.length) return { checked: false, indeterminate: false, disabled: true };
  const on = nodes.filter((node) => hasBit(node, flag)).length;
  return { checked: on === nodes.length, indeterminate: on > 0 && on < nodes.length, disabled: false };
}

function toggle(row: PermRow, flag: number, checked: boolean) {
  const nodes = subtree(row.node).filter((node) => (node.flags ?? []).some((item) => item.value === flag));
  for (const node of nodes) {
    node.granted = checked ? node.granted | flag : node.granted & ~flag;
  }
}

function toggleCollapse(row: PermRow) {
  const next = new Set(collapsed.value);
  if (next.has(row.id)) next.delete(row.id);
  else next.add(row.id);
  collapsed.value = next;
}

const columns = computed<DataTableColumns<PermRow>>(() => {
  const list: DataTableColumns<PermRow> = [
    {
      title: t('admin.menuResource'),
      key: 'menu',
      width: 300,
      fixed: 'left',
      render: (row) =>
        h(
          'span',
          { class: 'perm-menu', style: { paddingLeft: `${row.depth * 18}px` } },
          [
            row.hasChildren
              ? h(
                  NButton,
                  { text: true, size: 'tiny', onClick: () => toggleCollapse(row) },
                  { default: () => h(NIcon, { component: row.collapsed ? ChevronForwardOutline : ChevronDownOutline }) },
                )
              : h('span', { class: 'perm-placeholder' }),
            h('span', { class: 'perm-name' }, row.displayName),
            h('span', { class: 'caption muted mono' }, row.name),
          ],
        ),
    },
  ];
  for (const flag of flagColumns.value) {
    list.push({
      title: flag.name,
      key: `flag-${flag.value}`,
      width: 82,
      align: 'center',
      render: (row) => {
        const state = stateOf(row, flag.value);
        return h(NCheckbox, {
          checked: state.checked,
          indeterminate: state.indeterminate,
          disabled: state.disabled,
          onUpdateChecked: (checked: boolean) => toggle(row, flag.value, checked),
        });
      },
    });
  }
  list.push({
    title: t('admin.selectAll'),
    key: 'all',
    width: 70,
    align: 'center',
    render: (row) => {
      const available = subtree(row.node).flatMap((node) => node.flags ?? []).map((flag) => flag.value);
      const unique = Array.from(new Set(available));
      const on = unique.filter((bit) => subtree(row.node).some((node) => (node.flags ?? []).some((flag) => flag.value === bit) && hasBit(node, bit)));
      let checked = unique.length > 0 && on.length === unique.length;
      let indeterminate = on.length > 0 && on.length < unique.length;
      return h(NCheckbox, {
        checked,
        indeterminate,
        disabled: !unique.length,
        onUpdateChecked: (value: boolean) => {
          for (const node of subtree(row.node)) {
            for (const flag of node.flags ?? []) {
              node.granted = value ? node.granted | flag.value : node.granted & ~flag.value;
            }
          }
          checked = value;
          indeterminate = false;
        },
      });
    },
  });
  return list;
});

async function loadRoles() {
  loadingRoles.value = true;
  error.value = '';
  try {
    const res = await cubeApi.page.getList<Record<string, unknown>>('/Admin/Role', { pageSize: 1000 });
    const list = Array.isArray(res.data) ? res.data : [];
    roles.value = list.map((row) => ({
      id: Number(row.id ?? row.Id ?? 0),
      name: String(row.name ?? row.Name ?? ''),
      displayName: row.displayName ? String(row.displayName) : undefined,
    }));
    const queryRole = Number(route.query.roleId ?? 0);
    if (queryRole) roleId.value = queryRole;
    else if (!roleId.value && roles.value.length) roleId.value = roles.value[0].id;
    if (roleId.value) await loadTree();
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loadingRoles.value = false;
  }
}

function normalizeTree(nodes: unknown): PermNode[] {
  if (!Array.isArray(nodes)) return [];
  return nodes.map((item) => {
    const node = item as Record<string, unknown>;
    return {
      id: Number(node.id ?? 0),
      name: String(node.name ?? ''),
      displayName: String(node.displayName ?? node.name ?? ''),
      flags: Array.isArray(node.flags) ? (node.flags as PermFlag[]).map((flag) => ({ value: Number(flag.value), name: String(flag.name) })) : [],
      granted: Number(node.granted ?? 0) || 0,
      children: normalizeTree(node.children),
    };
  });
}

async function loadTree() {
  if (!roleId.value) return;
  loadingTree.value = true;
  error.value = '';
  try {
    const res = await cubeApi.client.get('/Admin/Role/PermissionTree', { params: { roleId: roleId.value } });
    const payload = (res as { data?: Record<string, unknown> }).data ?? {};
    const data = (payload.data ?? payload) as Record<string, unknown>;
    tree.value = normalizeTree(data.tree);
    collapsed.value = new Set();
  } catch (ex) {
    tree.value = [];
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loadingTree.value = false;
  }
}

function expandAll() {
  collapsed.value = new Set();
}

function collapseAll() {
  const ids = new Set<number>();
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      if (node.children?.length) ids.add(node.id);
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  collapsed.value = ids;
}

async function savePermission() {
  if (!roleId.value) return;
  saving.value = true;
  error.value = '';
  try {
    await cubeApi.client.post('/Admin/Role/SavePermission', { RoleId: roleId.value, Permission: permissionString.value });
    message.success(t('common.success'));
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    saving.value = false;
  }
}

function copyPermission() {
  void navigator.clipboard?.writeText(permissionString.value);
  message.success(t('common.copied'));
}

onMounted(loadRoles);
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.perm-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.perm-menu {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.perm-name {
  font-weight: 500;
}

.perm-placeholder {
  display: inline-block;
  width: 22px;
}

.perm-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.preview-text {
  flex: 1;
  padding: 4px 8px;
  border-radius: var(--radius);
  background: var(--bg-fill);
  font-size: 12px;
  word-break: break-all;
}
</style>
