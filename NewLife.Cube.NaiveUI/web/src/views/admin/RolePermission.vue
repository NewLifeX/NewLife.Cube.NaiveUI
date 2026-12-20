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
          :value="roleId"
          :options="roleOptions"
          :placeholder="t('admin.selectRole')"
          :loading="loadingRoles"
          style="width: 200px"
          filterable
          @update:value="selectRole"
        />
        <n-button @click="expandAll">{{ t('admin.expandAll') }}</n-button>
        <n-button @click="collapseAll">{{ t('admin.collapseAll') }}</n-button>
        <n-button type="primary" :loading="saving" :disabled="!canSave" @click="savePermission">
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
        <!-- SPA-49r：整菜单快捷操作，一次性作用到整棵树 -->
        <n-space :size="4" class="perm-bulk">
          <n-button size="tiny" :disabled="!roleId || restricted" @click="applyBulk('all')">{{ t('role.grantAll') }}</n-button>
          <n-button size="tiny" :disabled="!roleId" @click="applyBulk('read')">{{ t('role.grantReadOnly') }}</n-button>
          <n-button size="tiny" :disabled="!roleId" @click="applyBulk('none')">{{ t('role.revokeAll') }}</n-button>
        </n-space>
        <span class="caption muted">
          {{ t('admin.expandAll') }} / {{ t('admin.collapseAll') }} ·
          {{ rows.length }} {{ t('admin.menuLabel') }}
        </span>
      </div>
      <!-- 受限模式（租户管理员）：只能改动自己拥有的权限位，必须说明清楚 -->
      <n-alert v-if="restricted" type="info" :bordered="false" class="perm-restricted" data-testid="perm-restricted-hint">
        {{ t('role.restrictedHint') }}
      </n-alert>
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
import { NButton, NCheckbox, NDataTable, NIcon, NSpace, NTag, useDialog, useMessage, type DataTableColumns } from 'naive-ui';
import { ChevronForwardOutline, ChevronDownOutline } from '@vicons/ionicons5';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';
import {
  applyPermissionBulk,
  flattenPermissionTree,
  toPermissionString,
  type PermissionBulkKind,
  type PermissionNode,
} from '@/utils/permissionTree';
import {
  RoleTreeLoadGuard,
  canSaveRolePermission,
  decideRoleSwitch,
  isRolePermissionDirty,
} from '@/utils/rolePermissionWorkspace';

/**
 * 批量操作使用的整棵树快照。
 *
 * 受限模式下，后端只下发自己拥有的权限位，而 `granted` 仍包含系统管理员授予的其它位；
 * 这些位不能出现在批量操作的输入里（否则会被当作可编辑范围），
 * 因此输入快照的 flags 只保留自己拥有的位，再交给纯函数计算。
 *
 * @param nodes 当前权限树
 * @returns 仅含自己可授予位的权限树
 */
function restrictedSnapshot(nodes: PermNode[]): PermissionNode[] {
  return nodes.map((node) => {
    const owned = ownedById.get(node.id) ?? 0;
    return {
      id: node.id,
      name: node.name,
      displayName: node.displayName,
      flags: (node.flags ?? []).filter((flag) => (owned & flag.value) !== 0).map((flag) => ({ value: flag.value, name: flag.name })),
      granted: node.granted,
      children: node.children?.length ? restrictedSnapshot(node.children) : node.children,
    };
  });
}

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
const dialog = useDialog();

const roles = ref<Array<{ id: number; name: string; displayName?: string }>>([]);
const roleId = ref<number | null>(null);
const loadingRoles = ref(false);
const loadingTree = ref(false);
const saving = ref(false);
const error = ref('');
const tree = ref<PermNode[]>([]);
const savedPermission = ref('');
const loadGuard = new RoleTreeLoadGuard();
const collapsed = ref<Set<number>>(new Set());
/** 受限模式（租户管理员）：只能改动自己拥有的权限位 */
const restricted = ref(false);
/**
 * 受限模式下自己拥有的位（按菜单编号）。
 *
 * 后端**不下发** `owned`：受限时 `flags` 已经是当前用户拥有的权限位，
 * 而 `granted` 是**目标角色**当前的位。因此自有位必须从 `flags` 聚合，
 * 不能用 `granted` 推算——目标角色某菜单一个位都没有时（granted=0），
 * 用错来源会让租户管理员无法给角色新增任何权限。
 */
const ownedById = new Map<number, number>();

/** 从权限位聚合自有位掩码 */
function ownedMaskOf(node: PermNode): number {
  return (node.flags ?? []).reduce((mask, flag) => mask | flag.value, 0);
}

const roleOptions = computed(() => roles.value.map((role) => ({ label: role.displayName || role.name, value: role.id })));

const flagColumns = computed(() => {
  // 权限位按「名称」做列：同一位值在不同控制器含义不同（Edit 既可能是 2 也可能是 4），
  // 按值编号做列会把含义不同的位挤到同一列，勾选时互相覆盖。
  const names: string[] = [];
  const walk = (nodes: PermNode[]) => {
    for (const node of nodes) {
      for (const flag of node.flags ?? []) {
        if (!names.includes(flag.name)) names.push(flag.name);
      }
      walk(node.children ?? []);
    }
  };
  walk(tree.value);
  return names;
});

/**
 * 某菜单在给定位名下的位掩码（不同菜单可能用不同位值表示同一个操作）。
 *
 * @param node 菜单节点
 * @param name 位名
 * @returns 位掩码；该菜单没有此操作时返回 0
 */
function maskOfName(node: PermNode, name: string): number {
  let mask = 0;
  for (const flag of node.flags ?? []) if (flag.name === name) mask |= flag.value;
  return mask;
}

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

const dirty = computed(() => isRolePermissionDirty(permissionString.value, savedPermission.value));
const canSave = computed(() => canSaveRolePermission(roleId.value, dirty.value, saving.value));

function hasBit(node: PermNode, bit: number): boolean {
  return ((node.granted ?? 0) & bit) === bit;
}

function subtree(node: PermNode): PermNode[] {
  const result: PermNode[] = [node];
  for (const child of node.children ?? []) result.push(...subtree(child));
  return result;
}

/** 扁平遍历整棵树（先序） */
function flattenNodes(nodes: PermNode[]): PermNode[] {
  return nodes.flatMap((node) => [node, ...flattenNodes(node.children ?? [])]);
}

function stateOf(row: PermRow, name: string) {
  const nodes = subtree(row.node).filter((node) => maskOfName(node, name) !== 0);
  if (!nodes.length) return { checked: false, indeterminate: false, disabled: true };
  const on = nodes.filter((node) => (node.granted & maskOfName(node, name)) === maskOfName(node, name)).length;
  return { checked: on === nodes.length, indeterminate: on > 0 && on < nodes.length, disabled: false };
}

function toggle(row: PermRow, name: string, checked: boolean) {
  const nodes = subtree(row.node);
  for (const node of nodes) {
    const mask = maskOfName(node, name);
    if (!mask) continue;
    const owned = ownedById.get(node.id) ?? 0;
    // 受限模式：未拥有的位不能通过树父级或单格勾选授予
    if (restricted.value && checked && (mask & ~owned) !== 0) continue;
    if (checked) node.granted |= mask;
    else node.granted &= ~mask;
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
  for (const name of flagColumns.value) {
    list.push({
      title: name,
      key: `flag-${name}`,
      width: 82,
      align: 'center',
      render: (row) => {
        const state = stateOf(row, name);
        return h(NCheckbox, {
          checked: state.checked,
          indeterminate: state.indeterminate,
          disabled: state.disabled,
          onUpdateChecked: (checked: boolean) => toggle(row, name, checked),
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
      const unique = Array.from(new Set(subtree(row.node).flatMap((node) => (node.flags ?? []).map((flag) => flag.value))));
      const on = unique.filter((bit) => subtree(row.node).some((node) => hasBit(node, bit)));
      const checked = unique.length > 0 && on.length === unique.length;
      const indeterminate = on.length > 0 && on.length < unique.length;
      return h(NCheckbox, {
        checked,
        indeterminate,
        disabled: !unique.length,
        onUpdateChecked: (value: boolean) => {
          for (const node of subtree(row.node)) {
            for (const flag of node.flags ?? []) {
              // 受限模式：未拥有的位不能被勾选
              if (restricted.value && value && ((ownedById.get(node.id) ?? 0) & flag.value) === 0) continue;
              node.granted = value ? node.granted | flag.value : node.granted & ~flag.value;
            }
          }
        },
      });
    },
  });
  return list;
});

/**
 * 整菜单快捷操作（SPA-49r）：全部权限 / 只读权限 / 清空权限，一次性作用到整棵树。
 *
 * 受限模式（租户管理员）下只改自己已拥有的权限位：
 * - 「全部」不会凭空增加未拥有的位；
 * - 「只读」只去掉已拥有的可写位；
 * - 「清空」只清掉已拥有的位。
 * 组件里的树是可变对象，批量操作直接更新 `granted`，再由渲染层重新计算列状态。
 */
function applyBulk(kind: PermissionBulkKind) {
  if (!roleId.value) return;
  // 受限模式：输入快照只含自己拥有的位，批量操作不会触碰系统管理员授予的其它位
  const snapshot = restricted.value ? restrictedSnapshot(tree.value) : (tree.value as unknown as PermissionNode[]);
  const next = applyPermissionBulk(snapshot, kind, restricted.value);
  // 回写到同一批节点，保持 rows / 列状态基于原对象引用
  const byId = new Map<number, number>();
  for (const node of flattenPermissionTree(next)) byId.set(node.id, node.granted);
  for (const node of tree.value) writeGranted(node, byId);
  message.success(t('role.bulkApplied'));
}

/** 按新位掩码回写整棵子树 */
function writeGranted(node: PermNode, byId: Map<number, number>) {
  node.granted = byId.get(node.id) ?? node.granted;
  for (const child of node.children ?? []) writeGranted(child, byId);
}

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

/** 清空当前权限树、草稿基线与受限模式缓存 */
function resetTreeState() {
  tree.value = [];
  restricted.value = false;
  ownedById.clear();
  collapsed.value = new Set();
  savedPermission.value = '';
  error.value = '';
}

async function loadTree(targetRoleId: number | null = roleId.value) {
  if (!targetRoleId) {
    loadGuard.begin(null);
    resetTreeState();
    loadingTree.value = false;
    return;
  }
  const version = loadGuard.begin(targetRoleId);
  resetTreeState();
  loadingTree.value = true;
  try {
    const res = await cubeApi.client.get('/Admin/Role/PermissionTree', { params: { roleId: targetRoleId } });
    if (!loadGuard.isCurrent(version, roleId.value)) return;
    const payload = (res as { data?: Record<string, unknown> }).data ?? {};
    const data = (payload.data ?? payload) as Record<string, unknown>;
    const nextTree = normalizeTree(data.tree);
    tree.value = nextTree;
    savedPermission.value = toPermissionString(nextTree);
    // 受限标记：租户管理员只能改动自己拥有的权限位
    restricted.value = data.restricted === true || data.Restricted === true;
    // 受限模式下后端只下发自己拥有的 flags，把它们聚合成自有位（不是 granted）
    ownedById.clear();
    for (const node of flattenNodes(nextTree)) ownedById.set(node.id, ownedMaskOf(node));
    collapsed.value = new Set();
  } catch (ex) {
    if (!loadGuard.isCurrent(version, roleId.value)) return;
    resetTreeState();
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    if (loadGuard.isCurrent(version, roleId.value)) loadingTree.value = false;
  }
}

function applyRoleSelection(nextRoleId: number | null) {
  if (nextRoleId === roleId.value) return;
  roleId.value = nextRoleId;
  void loadTree(nextRoleId);
}

/** 选择角色：有未保存权限改动时先确认，取消或关闭确认框都保持原角色与草稿 */
function selectRole(nextRoleId: number | null) {
  const decision = decideRoleSwitch(roleId.value, nextRoleId, dirty.value);
  if (decision === 'keep') return;
  if (decision === 'confirm') {
    dialog.warning({
      title: t('list.unsavedTitle'),
      content: t('list.unsavedMessage'),
      positiveText: t('common.confirm'),
      negativeText: t('common.cancel'),
      onPositiveClick: () => applyRoleSelection(nextRoleId),
    });
    return;
  }
  applyRoleSelection(nextRoleId);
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
  const targetRoleId = roleId.value;
  const payload = permissionString.value;
  if (!canSaveRolePermission(targetRoleId, dirty.value, saving.value) || targetRoleId === null) return;
  const version = loadGuard.currentVersion;
  saving.value = true;
  error.value = '';
  try {
    await cubeApi.client.post('/Admin/Role/SavePermission', { RoleId: targetRoleId, Permission: payload });
    // 保存期间若又编辑了树，当前权限串仍不同于刚提交的基线，会继续保持 dirty。
    // 保存期间若已切换角色并开始新加载，旧请求不能改写新角色的基线。
    if (loadGuard.isCurrent(version, roleId.value)) savedPermission.value = payload;
    message.success(t('common.success'));
  } catch (ex) {
    if (loadGuard.isCurrent(version, roleId.value)) error.value = ex instanceof Error ? ex.message : t('common.failed');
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
  flex-wrap: wrap;
}

.perm-bulk {
  margin-inline-start: 4px;
}

.perm-restricted {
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
