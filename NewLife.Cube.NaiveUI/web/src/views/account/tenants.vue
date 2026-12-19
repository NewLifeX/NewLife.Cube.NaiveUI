<template>
  <div class="tenants-page" data-testid="tenants-page">
    <UserNav />
    <n-card :title="t('tenant.title')" class="tenants-card">
      <template #header-extra>
        <n-space :size="8">
          <n-button size="small" :loading="loading" :disabled="switching !== null" data-testid="tenants-refresh" @click="load">
            {{ t('common.refresh') }}
          </n-button>
          <n-button size="small" @click="router.push('/account/profile')">{{ t('nav.profile') }}</n-button>
        </n-space>
      </template>

      <n-alert v-if="error" type="error" :bordered="false" class="tenants-alert" data-testid="tenants-error">
        {{ error }}
      </n-alert>

      <n-spin :show="loading">
        <div v-if="!data && !loading && !error" class="tenants-placeholder" />

        <n-empty
          v-else-if="data && !data.enableTenant"
          :description="t('tenant.notEnabled')"
          data-testid="tenants-not-enabled"
        />

        <template v-else-if="data">
          <p class="tenants-hint">{{ t('tenant.pageHint') }}</p>

          <div class="tenants-current" data-testid="tenants-current">
            <span class="tenants-label">{{ t('tenant.current') }}</span>
            <n-tag type="success" size="small" :bordered="false" data-testid="tenants-current-name">
              {{ current.isAdminConsole ? t('nav.systemAdmin') : current.name }}
            </n-tag>
            <span v-if="current.code" class="tenants-code mono">{{ current.code }}</span>
            <span class="tenants-count">{{ t('tenant.count', data.items.length) }}</span>
            <n-button
              v-if="returnToConsole"
              type="primary"
              size="small"
              :loading="switching === 0"
              :disabled="switching !== null"
              data-testid="tenant-back-admin"
              @click="doSwitch(0)"
            >
              {{ t('tenant.backToAdmin') }}
            </n-button>
          </div>

          <n-empty v-if="!data.items.length" :description="t('tenant.empty')" data-testid="tenants-empty" />
          <n-data-table
            v-else
            :columns="columns"
            :data="data.items"
            :row-key="(row: TenantMembership) => row.tenantId"
            :row-props="rowProps"
            :pagination="false"
            :scroll-x="880"
            size="small"
            data-testid="tenants-table"
          />
        </template>
      </n-spin>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, useMessage, type DataTableColumns } from 'naive-ui';
import { fetchTenants, switchTenant, switchingTenantId as switching, TenantSwitchBusyError } from '@/api/tenants';
import UserNav from '@/components/UserNav.vue';
import { useUserStore } from '@/stores/user';
import {
  canSwitchTenant,
  describeTenantFailure,
  disableReasonKey,
  formatJoinTime,
  isCurrentTenant,
  isMembershipEnabled,
  membershipStatusKey,
  resolveCurrentTenant,
  showReturnToConsole,
  tenantName,
  type TenantMembership,
  type TenantMembershipResult,
} from '@/utils/myTenants';
import { t } from '@/utils/i18n';

const router = useRouter();
const message = useMessage();
const userStore = useUserStore();

const loading = ref(false);
const error = ref('');
const data = ref<TenantMembershipResult | null>(null);

const current = computed(() => resolveCurrentTenant(data.value, userStore.userInfo));
const returnToConsole = computed(() => showReturnToConsole(data.value));

/** 页面内单点展示错误：不再弹全局提示，避免同一失败提示两次 */
function reportFailure(err: unknown, fallbackKey: string) {
  const failure = describeTenantFailure(err, t(fallbackKey), t('status.network'));
  if (!failure.unauthorized) error.value = failure.message;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await fetchTenants();
  } catch (ex) {
    data.value = null;
    reportFailure(ex, 'tenant.loadFailed');
  } finally {
    loading.value = false;
  }
}

async function doSwitch(tenantId: number) {
  // 顶栏与本页共用一把切换锁；进行中拒绝重复调用
  if (switching.value !== null) return;
  error.value = '';
  try {
    await switchTenant(tenantId);
    message.success(t('tenant.switchSuccess'));
    window.location.reload();
  } catch (ex) {
    if (ex instanceof TenantSwitchBusyError) return;
    reportFailure(ex, 'tenant.switchFailed');
  }
}

function rowProps(row: TenantMembership) {
  return { 'data-testid': `tenant-row-${row.tenantId}` };
}

const columns = computed<DataTableColumns<TenantMembership>>(() => {
  const currentId = data.value?.currentTenantId ?? 0;
  return [
    {
      title: t('tenant.name'),
      key: 'name',
      minWidth: 180,
      render: (row) =>
        h('span', { class: 'tenant-name-cell' }, [
          h('span', { class: 'tenant-name' }, tenantName(row)),
          isCurrentTenant(row, currentId)
            ? h(
                NTag,
                { type: 'success', size: 'small', bordered: false, 'data-testid': `tenant-current-tag-${row.tenantId}` },
                { default: () => t('tenant.current') },
              )
            : null,
        ]),
    },
    { title: t('tenant.code'), key: 'code', width: 130, render: (row) => row.code || '-' },
    { title: t('tenant.role'), key: 'roleNames', minWidth: 120, render: (row) => row.roleNames || '-' },
    {
      title: t('tenant.status'),
      key: 'status',
      width: 120,
      render: (row) =>
        h(
          NTag,
          {
            type: isMembershipEnabled(row) ? 'success' : 'warning',
            size: 'small',
            bordered: false,
            'data-testid': `tenant-status-${row.tenantId}`,
          },
          { default: () => t(membershipStatusKey(row)) },
        ),
    },
    { title: t('tenant.joinTime'), key: 'joinTime', width: 170, render: (row) => formatJoinTime(row.joinTime) },
    {
      title: t('tenant.reason'),
      key: 'reason',
      minWidth: 200,
      render: (row) => {
        const key = disableReasonKey(row);
        return key ? h('span', { 'data-testid': `tenant-reason-${row.tenantId}` }, t(key)) : '-';
      },
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 190,
      fixed: 'right',
      render: (row) => {
        // 成员管理入口：每个租户行都可达（SPA-63r），成员页按 tenantId 加载
        const members = h(
          NButton,
          {
            text: true,
            size: 'small',
            type: 'primary',
            'data-testid': `tenant-members-${row.tenantId}`,
            onClick: () => router.push({ path: '/admin/tenant-members', query: { tenantId: String(row.tenantId) } }),
          },
          { default: () => t('tenant.members') },
        );
        if (isCurrentTenant(row, currentId)) {
          return h('span', { class: 'tenant-actions' }, [members, h('span', { class: 'tenant-muted' }, t('tenant.current'))]);
        }
        if (!canSwitchTenant(row, currentId)) {
          return h('span', { class: 'tenant-actions' }, [
            members,
            h('span', { class: 'tenant-muted', 'data-testid': `tenant-unavailable-${row.tenantId}` }, t('tenant.cannotSwitch')),
          ]);
        }
        return h('span', { class: 'tenant-actions' }, [
          members,
          h(
            NButton,
            {
              text: true,
              size: 'small',
              type: 'primary',
              loading: switching.value === row.tenantId,
              disabled: switching.value !== null,
              'data-testid': `tenant-switch-${row.tenantId}`,
              onClick: () => void doSwitch(row.tenantId),
            },
            { default: () => t('tenant.switch') },
          ),
        ]);
      },
    },
  ];
});

onMounted(() => {
  void load();
  // 刷新后 userInfo 可能尚未就绪，补一次以便管理员进入非成员租户时回退 tenantName
  if (!userStore.userInfo) void userStore.fetchUserInfo().catch(() => undefined);
});
</script>

<style scoped>
.tenants-page {
  padding: 0 16px 16px;
}

.tenants-card {
  max-width: 1080px;
  margin: 0 auto;
}

.tenants-alert {
  margin-bottom: 12px;
}

.tenants-hint {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--n-text-color-3);
}

.tenants-current {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.tenants-label {
  font-size: 13px;
  color: var(--n-text-color-3);
}

.tenants-code {
  font-size: 12px;
  color: var(--n-text-color-3);
}

.tenants-count {
  margin-inline-start: auto;
  font-size: 12px;
  color: var(--n-text-color-3);
}

.tenants-placeholder {
  min-height: 80px;
}

.mono {
  font-family: var(--font-mono);
}

:deep(.tenant-name-cell) {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

:deep(.tenant-actions) {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

:deep(.tenant-muted) {
  font-size: 12px;
  color: var(--n-text-color-3);
}
</style>
