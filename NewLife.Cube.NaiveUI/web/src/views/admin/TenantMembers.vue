<template>
  <div class="admin-page member-page" data-testid="tenant-member-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('tenantMember.title', tenantName || `#${tenantId}`) }}</h2>
        <p class="page-desc">{{ t('tenantMember.subtitle') }}</p>
      </div>
      <n-space :size="8">
        <n-button size="small" @click="router.push('/account/tenants')">{{ t('tenantMember.back') }}</n-button>
        <n-button size="small" :loading="loading" @click="load">{{ t('common.refresh') }}</n-button>
      </n-space>
    </div>

    <n-alert v-if="!tenantId" type="warning" :bordered="false" class="mb-3" data-testid="tenant-member-missing">
      {{ t('tenantMember.needTenant') }}
    </n-alert>
    <n-alert v-else-if="error" type="error" :bordered="false" class="mb-3" data-testid="tenant-member-error">
      {{ error }}
      <n-button text type="primary" @click="load">{{ t('common.retry') }}</n-button>
    </n-alert>

    <n-card v-if="tenantId" size="small" class="member-add-card">
      <!-- 按用户模糊搜索后加入：用户选择器走远程检索，提交用户编号 -->
      <div class="member-add-row">
        <UserSearchSelect
          :value="userId"
          :placeholder="t('search.userHint')"
          class="member-user-select"
          @update:value="(value?: number) => (userId = value)"
        />
        <n-select
          v-model:value="roleIds"
          class="member-role-select"
          multiple
          filterable
          clearable
          :options="roleOptions"
          :placeholder="t('tenantMember.roles')"
        />
        <n-button type="primary" :loading="acting" :disabled="!userId" @click="add">
          {{ t('tenantMember.add') }}
        </n-button>
      </div>
    </n-card>

    <n-card v-if="tenantId" size="small">
      <n-data-table
        size="small"
        :columns="columns"
        :data="members"
        :loading="loading"
        :row-key="(row: TenantMemberRow) => row.id"
        :pagination="{ pageSize: 20 }"
        :scroll-x="900"
        :bordered="false"
        data-testid="tenant-member-table"
      >
        <template #empty>
          <n-empty :description="t('tenantMember.empty')" data-testid="tenant-member-empty" />
        </template>
      </n-data-table>
    </n-card>
  </div>
</template>

<script setup lang="ts">
/**
 * 租户成员管理（SPA-63r）。
 *
 * 从租户列表行的「成员」入口进入，路由携带 `?tenantId=`。页面支持：
 * - 按用户模糊搜索后加入（远程用户检索，提交用户编号）；
 * - 启用/停用成员；
 * - 移除成员（租户管理员与当前登录用户先隐藏按钮，后端另有校验）。
 *
 * 接口调用集中在 `api/tenantMembers`，保护规则在 `memberGuard`，便于单测。
 */
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NTag, useMessage, type DataTableColumns } from 'naive-ui';
import UserSearchSelect from '@/components/UserSearchSelect.vue';
import { t } from '@/utils/i18n';
import { useUserStore } from '@/stores/user';
import {
  addMember,
  fetchMembers,
  fetchRoles,
  fetchTenant,
  memberGuard,
  removeMember,
  toggleMember,
  type MemberGuard,
  type TenantMemberRow,
  type TenantRoleOption,
} from '@/api/tenantMembers';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const userStore = useUserStore();

const tenantId = computed(() => Number(route.query.tenantId) || 0);
const tenantName = ref('');
const managerId = ref(0);
const members = ref<TenantMemberRow[]>([]);
const roles = ref<TenantRoleOption[]>([]);
const loading = ref(false);
const acting = ref(false);
const error = ref('');
const userId = ref<number | undefined>();
const roleIds = ref<number[]>([]);

const selfId = computed(() => Number(userStore.userInfo?.id) || 0);
const roleOptions = computed(() => roles.value.map((role) => ({ label: role.name, value: role.id })));

async function load(): Promise<void> {
  error.value = '';
  const id = tenantId.value;
  if (id <= 0) {
    members.value = [];
    return;
  }
  loading.value = true;
  try {
    const [tenant, options] = await Promise.all([fetchTenant(id), fetchRoles()]);
    tenantName.value = tenant.name;
    managerId.value = tenant.managerId;
    // 租户限定了角色组时，只允许授予组内角色
    roles.value = tenant.roleIds.length ? options.filter((role) => tenant.roleIds.includes(role.id)) : options;
    members.value = await fetchMembers(id);
  } catch (ex) {
    members.value = [];
    error.value = ex instanceof Error ? ex.message : t('tenantMember.loadFailed');
  } finally {
    loading.value = false;
  }
}

function guardOf(row: TenantMemberRow): MemberGuard {
  return memberGuard(row, managerId.value, selfId.value);
}

async function add(): Promise<void> {
  if (!userId.value) {
    message.warning(t('tenantMember.needUser'));
    return;
  }
  acting.value = true;
  try {
    await addMember(tenantId.value, userId.value, roleIds.value);
    message.success(t('common.success'));
    userId.value = undefined;
    roleIds.value = [];
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    acting.value = false;
  }
}

async function toggle(row: TenantMemberRow): Promise<void> {
  acting.value = true;
  try {
    await toggleMember(row.id, !row.enable);
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    acting.value = false;
  }
}

async function remove(row: TenantMemberRow): Promise<void> {
  acting.value = true;
  try {
    await removeMember(row.id);
    message.success(t('common.success'));
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    acting.value = false;
  }
}

const columns = computed<DataTableColumns<TenantMemberRow>>(() => [
  { title: t('tenantMember.user'), key: 'userName', minWidth: 160 },
  { title: t('tenantMember.roles'), key: 'roleNames', minWidth: 160, render: (row) => row.roleNames || '-' },
  {
    title: t('tenantMember.status'),
    key: 'enable',
    width: 110,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.enable ? 'success' : 'default' },
        { default: () => t(row.enable ? 'tenantMember.enable' : 'tenantMember.disable') },
      ),
  },
  { title: t('tenantMember.joined'), key: 'joinedAt', width: 180, render: (row) => row.joinedAt || '-' },
  {
    title: t('common.actions'),
    key: 'actions',
    width: 180,
    fixed: 'right',
    render: (row) => {
      const guard = guardOf(row);
      // 租户管理员不能被停用/移除；自己只能被停用，不能移除
      const canToggle = guard !== 'admin';
      const canRemove = guard === null;
      return h(NSpace, { size: 4 }, {
        default: () => [
          canToggle
            ? h(NButton, { text: true, size: 'tiny', type: 'primary', loading: acting.value, onClick: () => void toggle(row) },
                { default: () => t(row.enable ? 'tenantMember.disable' : 'tenantMember.enable') })
            : null,
          canRemove
            ? h(
                NPopconfirm,
                { positiveText: t('tenantMember.remove'), negativeText: t('common.cancel'), onPositiveClick: () => void remove(row) },
                {
                  trigger: () => h(NButton, { text: true, size: 'tiny', type: 'error' }, { default: () => t('tenantMember.remove') }),
                  default: () => t('tenantMember.removeConfirm'),
                },
              )
            : null,
          guard === 'admin' ? h('span', { class: 'caption muted' }, t('tenantMember.admin')) : null,
          guard === 'self' ? h('span', { class: 'caption muted' }, t('tenantMember.self')) : null,
        ],
      });
    },
  },
]);

watch(tenantId, () => {
  userId.value = undefined;
  roleIds.value = [];
  void load();
});

onMounted(() => {
  void load();
  if (!userStore.userInfo) void userStore.fetchUserInfo().catch(() => undefined);
});
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.mb-3 {
  margin-bottom: 12px;
}

.member-add-card {
  margin-bottom: 12px;
}

.member-add-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.member-user-select {
  width: 280px;
}

.member-role-select {
  width: 280px;
}

@media (max-width: 768px) {
  .member-user-select,
  .member-role-select {
    width: 100%;
  }
}
</style>
