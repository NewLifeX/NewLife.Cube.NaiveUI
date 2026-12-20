<template>
  <div class="profile-page">
    <UserNav />
    <n-spin :show="loading">
      <div class="profile-shell">
        <aside class="profile-side">
          <n-card class="identity-card">
            <div class="identity-head">
              <n-avatar round :size="64" :src="form.avatar || undefined">
                {{ (form.displayName || form.name || 'U').charAt(0) }}
              </n-avatar>
              <div class="identity-text">
                <div class="identity-name">{{ form.displayName || form.name || '-' }}</div>
                <div class="identity-account">@{{ form.name || '-' }}</div>
                <div class="identity-tags">
                  <n-tag size="small" :bordered="false">{{ form.roleName || t('account.role') }}</n-tag>
                  <n-tag size="small" :type="info?.online ? 'success' : 'default'" :bordered="false">
                    {{ info?.online ? t('nav.online') : t('nav.offline') }}
                  </n-tag>
                </div>
              </div>
            </div>

            <dl class="identity-stats">
              <div>
                <dt>{{ t('account.logins') }}</dt>
                <dd>{{ info?.logins ?? '-' }}</dd>
              </div>
              <div>
                <dt>{{ t('account.lastLogin') }}</dt>
                <dd>{{ info?.lastLogin || '-' }}</dd>
              </div>
              <div>
                <dt>{{ t('account.lastIP') }}</dt>
                <dd class="mono">{{ info?.lastLoginIP || '-' }}</dd>
              </div>
              <div>
                <dt>{{ t('account.registerTime') }}</dt>
                <dd>{{ registerText }}</dd>
              </div>
            </dl>

            <div class="identity-actions">
              <n-button
                block
                :loading="exporting"
                :disabled="exporting"
                data-role="export-personal"
                @click="exportPersonal"
              >
                <template #icon>
                  <n-icon><DownloadOutline /></n-icon>
                </template>
                {{ t('common.export') }}
              </n-button>
              <n-button type="primary" secondary block @click="router.push('/account/security')">
                {{ t('account.securityTitle') }}
              </n-button>
              <n-button block @click="router.push('/home')">{{ t('common.backHome') }}</n-button>
            </div>
          </n-card>

          <n-card v-if="tenantSummaryVisible" :title="t('tenant.title')" size="small" class="tenant-summary" data-testid="profile-tenants">
            <template #header-extra>
              <n-button v-if="tenantData?.enableTenant" text type="primary" data-testid="profile-tenants-more" @click="router.push('/account/tenants')">
                {{ t('tenant.viewAll') }}
              </n-button>
            </template>

            <n-spin v-if="tenantLoading" size="small" />
            <n-alert v-else-if="tenantError" type="error" :bordered="false" data-testid="profile-tenants-error">
              {{ tenantError }}
              <n-button text type="primary" @click="loadTenants">{{ t('common.retry') }}</n-button>
            </n-alert>
            <template v-else-if="tenantData">
              <div class="tenant-summary-current">
                <span class="tenant-summary-label">{{ t('tenant.current') }}</span>
                <strong data-testid="profile-current-tenant">
                  {{ currentTenant.isAdminConsole ? t('nav.systemAdmin') : currentTenant.name }}
                </strong>
              </div>
              <div v-if="tenantData.items.length" class="tenant-summary-tags">
                <n-tag
                  v-for="item in tenantData.items"
                  :key="item.tenantId"
                  size="small"
                  :bordered="false"
                  :type="isCurrentTenant(item, tenantData.currentTenantId) ? 'success' : isMembershipEnabled(item) ? 'default' : 'warning'"
                  :data-testid="`profile-tenant-${item.tenantId}`"
                >
                  {{ tenantName(item) }}
                  <template v-if="!isMembershipEnabled(item)"> · {{ t(membershipStatusKey(item)) }}</template>
                </n-tag>
              </div>
              <div v-else class="tenant-summary-label" data-testid="profile-tenants-empty">{{ t('tenant.empty') }}</div>
            </template>
          </n-card>
        </aside>

        <section class="profile-main">
          <n-card :title="t('account.profileTitle')" class="profile-card">
            <template #header-extra>
              <n-button type="primary" :loading="saving" @click="save">{{ t('account.save') }}</n-button>
            </template>

            <n-alert v-if="error" type="error" class="profile-alert" :bordered="false">{{ error }}</n-alert>

            <div class="avatar-block">
              <n-avatar round :size="72" :src="form.avatar || undefined">
                {{ (form.displayName || form.name || 'U').charAt(0) }}
              </n-avatar>
              <div class="avatar-actions">
                <n-input v-model:value="form.avatar" :placeholder="t('account.avatarUrl')" clearable style="width: 320px; max-width: 100%" />
                <n-button :loading="uploading" @click="chooseAvatar">{{ t('account.uploadAvatar') }}</n-button>
                <input ref="avatarInput" type="file" accept="image/*" class="hidden-input" @change="onAvatarFile" />
              </div>
            </div>

            <n-form :model="form" label-placement="top">
              <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
                <n-gi>
                  <n-form-item :label="t('login.username')">
                    <n-input :value="form.name" disabled />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('nav.role')">
                    <n-input :value="form.roleName || '-'" disabled />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('account.nickname')">
                    <n-input v-model:value="form.displayName" clearable />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('account.gender')">
                    <n-select v-model:value="form.sex" :options="sexOptions" />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('login.email')">
                    <n-input v-model:value="form.mail" :placeholder="t('account.emailPlaceholder')" clearable />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('account.mobile')">
                    <n-input v-model:value="form.mobile" :placeholder="t('account.mobilePlaceholder')" clearable />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('account.birthday')">
                    <n-date-picker v-model:value="birthdayTimestamp" type="date" clearable style="width: 100%" />
                  </n-form-item>
                </n-gi>
                <n-gi>
                  <n-form-item :label="t('account.registerTime')">
                    <n-input :value="form.registerTime || '-'" disabled />
                  </n-form-item>
                </n-gi>
                <n-gi :span="2">
                  <n-form-item :label="t('account.remark')">
                    <n-input v-model:value="form.remark" type="textarea" :autosize="{ minRows: 2 }" clearable />
                  </n-form-item>
                </n-gi>
              </n-grid>
            </n-form>
          </n-card>
        </section>
      </div>
    </n-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import { DownloadOutline } from '@vicons/ionicons5';
import type { UserInfo } from '@newlifex/cube';
import cubeApi from '@/api';
import { fetchTenants } from '@/api/tenants';
import UserNav from '@/components/UserNav.vue';
import { useUserStore } from '@/stores/user';
import { downloadPersonalData } from './profileExport.logic';
import {
  describeTenantFailure,
  isCurrentTenant,
  isMembershipEnabled,
  membershipStatusKey,
  resolveCurrentTenant,
  tenantName,
  type TenantMembershipResult,
} from '@/utils/myTenants';
import { t } from '@/utils/i18n';

const router = useRouter();
const message = useMessage();
const userStore = useUserStore();

// 租户摘要：与资料加载独立，失败只在摘要卡片内提示，不影响资料表单
const tenantLoading = ref(false);
const tenantError = ref('');
const tenantData = ref<TenantMembershipResult | null>(null);
const currentTenant = computed(() => resolveCurrentTenant(tenantData.value, userStore.userInfo));
// 加载失败（含 204/HTML/缺字段等无效响应）始终在卡片内提示，不能当作“未开启多租户”而隐藏；
// 加载中的占位只在已知开启多租户时显示，避免未开启的站点出现闪烁
const tenantSummaryVisible = computed(
  () =>
    tenantData.value?.enableTenant === true ||
    !!tenantError.value ||
    (tenantLoading.value && userStore.userInfo?.enableTenant === true),
);

async function loadTenants() {
  tenantLoading.value = true;
  tenantError.value = '';
  try {
    tenantData.value = await fetchTenants();
  } catch (ex) {
    tenantData.value = null;
    const failure = describeTenantFailure(ex, t('tenant.loadFailed'), t('status.network'));
    if (!failure.unauthorized) tenantError.value = failure.message;
  } finally {
    tenantLoading.value = false;
  }
}
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const exporting = ref(false);
const error = ref('');
const avatarInput = ref<HTMLInputElement | null>(null);
const info = ref<UserInfo | null>(null);
const registerText = computed(() => {
  const value = String(info.value?.registerTime ?? '');
  return !value || value.startsWith('0001') ? '-' : value;
});

const sexOptions = [
  { label: t('account.unknown'), value: 0 },
  { label: t('account.male'), value: 1 },
  { label: t('account.female'), value: 2 },
];

const form = reactive({
  name: '',
  displayName: '',
  roleName: '',
  sex: 0,
  mail: '',
  mobile: '',
  birthday: '',
  avatar: '',
  remark: '',
  registerTime: '',
});

/** 生日字符串 ↔ 日期控件时间戳 */
const birthdayTimestamp = computed({
  get: () => {
    if (!form.birthday) return null;
    const time = new Date(`${form.birthday}T00:00:00`).getTime();
    return Number.isNaN(time) ? null : time;
  },
  set: (value: number | null) => {
    if (value === null) {
      form.birthday = '';
      return;
    }
    const date = new Date(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    form.birthday = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  },
});

function applyUser(data: UserInfo | null | undefined) {
  info.value = data ?? null;
  if (!data) return;
  form.name = data.name ?? '';
  form.displayName = data.displayName ?? '';
  form.roleName = data.roleName ?? '';
  form.sex = Number(data.sex ?? 0) || 0;
  form.mail = data.mail ?? '';
  form.mobile = data.mobile ?? '';
  form.birthday = data.birthday && !data.birthday.startsWith('0001') ? String(data.birthday).slice(0, 10) : '';
  form.avatar = data.avatar ?? '';
  form.remark = data.remark ?? '';
  form.registerTime = data.registerTime && !data.registerTime.startsWith('0001') ? String(data.registerTime) : '';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await cubeApi.user.profile();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('account.loadFailed');
  } finally {
    loading.value = false;
  }
}

function chooseAvatar() {
  avatarInput.value?.click();
}

async function onAvatarFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  uploading.value = true;
  try {
    const res = await cubeApi.page.uploadFile('/Admin/User', file, {
      id: Number(userStore.userInfo?.id ?? 0),
      title: t('account.avatar'),
    });
    const path = res.data?.filePath;
    if (path) {
      form.avatar = String(path);
      message.success(t('account.avatarUploaded'));
    } else {
      message.error(res.message || t('common.uploadFailed'));
    }
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.uploadFailed'));
  } finally {
    uploading.value = false;
  }
}

async function save() {
  saving.value = true;
  error.value = '';
  try {
    const res = await cubeApi.user.updateProfile({
      id: Number(userStore.userInfo?.id ?? 0),
      displayName: form.displayName,
      sex: form.sex,
      mail: form.mail || null,
      mobile: form.mobile || null,
      birthday: form.birthday || null,
      avatar: form.avatar || null,
      remark: form.remark || null,
    });
    if (res.code !== 0) {
      error.value = res.message || t('common.saveFailed');
      return;
    }
    message.success(t('account.saved'));
    await userStore.fetchUserInfo();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.saveFailed');
  } finally {
    saving.value = false;
  }
}

/** 下载当前登录用户自己的个人数据：走带认证的 blob 请求，不在地址中携带令牌 */
async function exportPersonal(): Promise<void> {
  if (exporting.value) return;
  exporting.value = true;
  try {
    await downloadPersonalData((url, config) => cubeApi.client.get(url, config));
    message.success(t('common.success'));
  } catch (ex) {
    message.error(t('list.exportFailed', ex instanceof Error ? ex.message : ''));
  } finally {
    exporting.value = false;
  }
}

onMounted(() => {
  void loadTenants();
  void load();
});
</script>

<style scoped>
.profile-page {
  padding: 0 16px 16px;
}

.profile-shell {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
  max-width: 1080px;
  margin: 0 auto;
  align-items: start;
}

.identity-head {
  display: flex;
  gap: 14px;
  align-items: center;
}

.identity-text {
  min-width: 0;
}

.identity-name {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.identity-account {
  margin-top: 2px;
  font-size: 12px;
  color: var(--n-text-color-3);
}

.identity-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.identity-stats {
  margin: 18px 0 16px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.identity-stats div {
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--n-action-color, #fafafc);
  min-width: 0;
}

.identity-stats dt {
  font-size: 12px;
  color: var(--n-text-color-3);
}

.identity-stats dd {
  margin: 4px 0 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.45;
  white-space: normal;
  word-break: break-all;
}

.identity-actions {
  display: grid;
  gap: 8px;
}

.profile-card {
  min-height: 100%;
}

.tenant-summary {
  margin-top: 16px;
}

.tenant-summary-current {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}

.tenant-summary-label {
  font-size: 12px;
  color: var(--n-text-color-3);
}

.tenant-summary-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.profile-alert {
  margin-bottom: 12px;
}

.mono {
  font-family: var(--font-mono);
}

.avatar-block {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px dashed var(--n-border-color, #efeff5);
}

.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hidden-input {
  display: none;
}

@media (max-width: 860px) {
  .profile-shell {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

