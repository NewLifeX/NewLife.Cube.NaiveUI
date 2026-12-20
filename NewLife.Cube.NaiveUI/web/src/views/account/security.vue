<template>
  <div class="security-page">
    <UserNav />
    <n-spin :show="loading">
      <n-space vertical :size="16">
        <n-card :title="t('account.securityTitle')">
          <n-descriptions :column="2" bordered size="small">
            <n-descriptions-item :label="t('login.username')">{{ profile?.name || '-' }}</n-descriptions-item>
            <n-descriptions-item :label="t('nav.role')">{{ profile?.roleName || '-' }}</n-descriptions-item>
            <n-descriptions-item :label="t('login.email')">
              <span>{{ profile?.mail || t('account.notBound') }}</span>
              <n-tag v-if="profile?.mail" size="small" :type="profile.mailVerified ? 'success' : 'warning'" class="verify-tag">
                {{ profile.mailVerified ? t('account.verified') : t('account.unverified') }}
              </n-tag>
            </n-descriptions-item>
            <n-descriptions-item :label="t('account.mobile')">
              <span>{{ profile?.mobile || t('account.notBound') }}</span>
              <n-tag v-if="profile?.mobile" size="small" :type="profile.mobileVerified ? 'success' : 'warning'" class="verify-tag">
                {{ profile.mobileVerified ? t('account.verified') : t('account.unverified') }}
              </n-tag>
            </n-descriptions-item>
          </n-descriptions>

          <n-divider title-placement="left">{{ t('account.verifyContact') }}</n-divider>
          <n-form :model="contactForm" label-placement="left" label-width="auto">
            <n-grid :cols="'1 s:4'" :x-gap="12" responsive="screen">
              <n-gi>
                <n-form-item :label="t('notify.channel')">
                  <n-select v-model:value="contactForm.channel" :options="channelOptions" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('security.newAccount')">
                  <n-input v-model:value="contactForm.account" :placeholder="t('account.identifierPlaceholder')" clearable />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('login.code')">
                  <n-input-group>
                    <n-input v-model:value="contactForm.code" :placeholder="t('login.code')" clearable />
                    <n-button :disabled="contactCountdown > 0" @click="sendContactCode">
                      {{ contactCountdown > 0 ? `${contactCountdown}s` : t('login.sendCode') }}
                    </n-button>
                  </n-input-group>
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item>
                  <n-button type="primary" :loading="verifying" @click="verifyContact">{{ t('account.verify') }}</n-button>
                </n-form-item>
              </n-gi>
            </n-grid>
          </n-form>
        </n-card>

        <n-card :title="t('account.changePassword')">
          <n-alert v-if="passwordError" type="error" class="security-alert" :bordered="false">{{ passwordError }}</n-alert>
          <n-form :model="passwordForm" label-placement="top" @submit.prevent="changePassword">
            <n-grid :cols="'1 s:3'" :x-gap="16" responsive="screen">
              <n-gi>
                <n-form-item v-if="requireOldPass" :label="t('security.oldPassword')" required>
                  <n-input
                    v-model:value="passwordForm.oldPassword"
                    type="password"
                    show-password-on="click"
                    :placeholder="t('security.oldPassword')"
                    autocomplete="current-password"
                  />
                </n-form-item>
                <n-form-item v-else :label="t('security.oldPassword')">
                  <n-text depth="3" class="sso-password-note">
                    {{ t('security.ssoHint') }}<template v-if="ssoName"> · {{ ssoName }}</template>
                  </n-text>
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('security.newPassword')">
                  <n-input
                    v-model:value="passwordForm.newPassword"
                    type="password"
                    show-password-on="click"
                    autocomplete="new-password"
                  />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item :label="t('security.confirmPassword')">
                  <n-input
                    v-model:value="passwordForm.newPassword2"
                    type="password"
                    show-password-on="click"
                    autocomplete="new-password"
                  />
                </n-form-item>
              </n-gi>
            </n-grid>
            <n-button type="primary" :loading="changing" @click="changePassword">{{ t('account.changePassword') }}</n-button>
          </n-form>
        </n-card>

        <n-card :title="t('account.mfaTitle')">
          <n-space vertical>
            <n-alert v-if="!mfaAvailable" type="info" :bordered="false">{{ t('security.mfaUnavailable') }}</n-alert>
            <template v-else>
              <div class="security-row">
                <span>{{ t('common.status') }}：</span>
                <n-tag :type="mfaEnabled ? 'success' : 'default'" size="small">{{ mfaEnabled ? t('security.enabled') : t('security.disabled') }}</n-tag>
                <n-button v-if="!mfaEnabled" type="primary" size="small" @click="startMfaSetup">{{ t('common.enable') }}</n-button>
                <n-button v-else type="error" size="small" @click="openMfaDisable">{{ t('common.disable') }}</n-button>
              </div>

              <n-modal v-model:show="mfaSetupVisible" preset="card" :title="t('security.enableMfa')" style="width: 520px; max-width: 96vw">
                <n-alert type="info" :bordered="false" class="security-alert">
                  {{ t('security.mfaSetupHint') }}
                </n-alert>
                <n-descriptions :column="1" bordered size="small">
                  <n-descriptions-item :label="t('security.secret')">{{ mfaSecret }}</n-descriptions-item>
                  <n-descriptions-item :label="t('security.qrUri')">{{ mfaQrCodeUri }}</n-descriptions-item>
                </n-descriptions>
                <n-form :model="{}" label-placement="top" style="margin-top: 12px">
                  <n-form-item :label="t('login.code')">
                    <n-input v-model:value="mfaCode" :placeholder="t('security.enterSixCode')" clearable />
                  </n-form-item>
                </n-form>
                <template #footer>
                  <n-space justify="end">
                    <n-button @click="mfaSetupVisible = false">{{ t('common.cancel') }}</n-button>
                    <n-button type="primary" :loading="mfaActivating" @click="activateMfa">{{ t('security.confirmEnable') }}</n-button>
                  </n-space>
                </template>
              </n-modal>

              <n-modal v-model:show="mfaDisableVisible" preset="card" :title="t('security.disableMfa')" style="width: 420px; max-width: 96vw">
                <n-form :model="{}" label-placement="top">
                  <n-form-item :label="t('login.code')">
                    <n-input v-model:value="mfaCode" :placeholder="t('security.enterCurrentCode')" clearable />
                  </n-form-item>
                </n-form>
                <template #footer>
                  <n-space justify="end">
                    <n-button @click="mfaDisableVisible = false">{{ t('common.cancel') }}</n-button>
                    <n-button type="error" :loading="mfaDisabling" @click="disableMfa">{{ t('security.confirmDisable') }}</n-button>
                  </n-space>
                </template>
              </n-modal>
            </template>
          </n-space>
        </n-card>

        <n-card :title="t('account.bindsTitle')">
          <n-empty v-if="!binds?.connects?.length" :description="t('security.noBinding')" />
          <n-data-table v-else :columns="bindColumns" :data="binds.connects" :pagination="false" size="small" />
          <div v-if="binds?.oAuthItems?.length" class="bind-platforms">
            <span class="bind-label">{{ t('account.availablePlatforms') }}</span>
            <n-button
              v-for="item in binds.oAuthItems"
              :key="item.name"
              size="small"
              type="primary"
              secondary
              @click="bindPlatform(item.name || '')"
            >
              {{ item.nickName || item.name }}
            </n-button>
          </div>
        </n-card>

        <n-card :title="t('account.closeTitle')" class="danger-card">
          <n-alert type="error" :bordered="false">{{ t('security.closeWarning') }}</n-alert>
          <n-button type="error" style="margin-top: 12px" @click="closeAccount">{{ t('account.closeButton') }}</n-button>
        </n-card>
      </n-space>
    </n-spin>
  </div>
</template>

<script setup lang="ts">
import { h, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPopconfirm, useDialog, useMessage, type DataTableColumns } from 'naive-ui';
import type { BindsResult, LoginConfig, UserInfo } from '@newlifex/cube';
import cubeApi from '@/api';
import UserNav from '@/components/UserNav.vue';
import { validateChangePasswordForm } from '@/utils/password';
import { t } from '@/utils/i18n';

const router = useRouter();
const message = useMessage();
const dialog = useDialog();
const loading = ref(false);
const profile = ref<UserInfo | null>(null);
const config = ref<LoginConfig | null>(null);

// 联系方式验证
const contactForm = reactive({ channel: 'mail' as 'mail' | 'sms', account: '', code: '' });
const contactCountdown = ref(0);
const verifying = ref(false);
let contactTimer: ReturnType<typeof setInterval> | null = null;

const channelOptions = [
  { label: t('login.email'), value: 'mail' },
  { label: t('account.mobile'), value: 'sms' },
];

// 修改密码
const passwordForm = reactive({ oldPassword: '', newPassword: '', newPassword2: '' });
const passwordError = ref('');
const changing = ref(false);
/** 是否需要校验旧密码。SSO 登录可免，普通登录必须；策略接口不可用时保守要求旧密码 */
const requireOldPass = ref(true);
/** SSO 渠道标识（仅展示，不参与校验） */
const ssoName = ref('');

// MFA
const mfaAvailable = ref(false);
const mfaEnabled = ref(false);
const mfaSetupVisible = ref(false);
const mfaDisableVisible = ref(false);
const mfaSecret = ref('');
const mfaQrCodeUri = ref('');
const mfaCode = ref('');
const mfaActivating = ref(false);
const mfaDisabling = ref(false);

// 第三方绑定
const binds = ref<BindsResult | null>(null);

const bindColumns: DataTableColumns<Record<string, unknown>> = [
  { title: t('notify.platform'), key: 'provider' },
  { title: t('account.nickname'), key: 'nickName' },
  { title: t('security.bindTime'), key: 'createTime' },
  {
    title: t('common.actions'),
    key: 'operations',
    width: 90,
    render: (row) =>
      h(
        NPopconfirm,
        { onPositiveClick: () => void unbind(row) as any },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny', type: 'error' }, { default: () => t('security.unbind') }),
          default: () => t('security.unbindConfirm'),
        },
      ),
  },
];

async function load() {
  loading.value = true;
  try {
    const [profileRes, configRes, bindsRes, statusRes] = await Promise.all([
      cubeApi.user.profile(),
      cubeApi.user.getLoginConfig().catch(() => null),
      cubeApi.user.binds().catch(() => null),
      cubeApi.user.mfaStatus().catch(() => null),
    ]);
    profile.value = profileRes.data;
    config.value = configRes?.data ?? null;
    binds.value = bindsRes?.data ?? null;
    mfaAvailable.value = statusRes?.data?.available ?? config.value?.security?.mfaAvailable ?? false;
    mfaEnabled.value = statusRes?.data?.enabled ?? false;
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('security.loadFailed'));
  } finally {
    loading.value = false;
  }
}

async function sendContactCode() {
  if (!contactForm.account) {
    message.warning(t('account.identifierPlaceholder'));
    return;
  }
  try {
    const res = await cubeApi.user.sendCode({
      channel: contactForm.channel === 'mail' ? 'Mail' : 'Sms',
      username: contactForm.account,
      action: 'bind',
    });
    if (res.code !== 0) {
      message.error(res.message || t('common.sendFailed'));
      return;
    }
    message.success(t('common.codeSent'));
    contactCountdown.value = 60;
    if (contactTimer) clearInterval(contactTimer);
    contactTimer = setInterval(() => {
      contactCountdown.value -= 1;
      if (contactCountdown.value <= 0 && contactTimer) {
        clearInterval(contactTimer);
        contactTimer = null;
      }
    }, 1000);
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.sendFailed'));
  }
}

async function verifyContact() {
  if (!contactForm.account || !contactForm.code) {
    message.warning(t('security.fillAccountAndCode'));
    return;
  }
  verifying.value = true;
  try {
    const res = await cubeApi.user.verifyContact({
      channel: contactForm.channel,
      account: contactForm.account,
      code: contactForm.code,
    });
    if (res.code !== 0) {
      message.error(res.message || t('common.verifyFailed'));
      return;
    }
    message.success(t('security.contactVerified'));
    contactForm.code = '';
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.verifyFailed'));
  } finally {
    verifying.value = false;
  }
}

async function changePassword() {
  passwordError.value = '';
  const validationError = validateChangePasswordForm(passwordForm, config.value?.security, requireOldPass.value);
  if (validationError) {
    passwordError.value = validationError;
    return;
  }
  changing.value = true;
  try {
    // SSO 免旧密码场景不提交旧密码字段；共享 API 内部按需做 RSA Challenge 加密
    const res = await cubeApi.user.changePassword({
      oldPassword: requireOldPass.value ? passwordForm.oldPassword : undefined,
      newPassword: passwordForm.newPassword,
      newPassword2: passwordForm.newPassword2,
    });
    if (res.code !== 0) {
      passwordError.value = res.message || t('common.updateFailed');
      return;
    }
    message.success(t('security.passwordChanged'));
    passwordForm.oldPassword = '';
    passwordForm.newPassword = '';
    passwordForm.newPassword2 = '';
  } catch (ex) {
    passwordError.value = ex instanceof Error ? ex.message : t('common.updateFailed');
  } finally {
    changing.value = false;
  }
}

/** 查询改密前置条件：普通登录校验旧密码，SSO 登录隐藏并跳过旧密码 */
async function loadPasswordPolicy() {
  try {
    const res = await cubeApi.user.changePasswordPolicy();
    if (res?.code === 0 && typeof res.data?.requireOldPass === 'boolean') {
      requireOldPass.value = res.data.requireOldPass;
      ssoName.value = res.data.ssoName?.trim() || '';
    }
  } catch {
    // 接口不可用时保持保守默认：仍要求旧密码，避免 SSO 判断缺失导致安全降级
  }
}

async function startMfaSetup() {
  try {
    const res = await cubeApi.user.mfaSetup();
    if (res.code !== 0 || !res.data) {
      message.error(res.message || t('security.initFailed'));
      return;
    }
    mfaSecret.value = res.data.secret;
    mfaQrCodeUri.value = res.data.qrCodeUri;
    mfaCode.value = '';
    mfaSetupVisible.value = true;
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('security.initFailed'));
  }
}

async function activateMfa() {
  if (!mfaCode.value) {
    message.warning(t('common.codePlaceholder'));
    return;
  }
  mfaActivating.value = true;
  try {
    const res = await cubeApi.user.mfaActivate(mfaCode.value);
    if (res.code !== 0) {
      message.error(res.message || t('security.enableFailed'));
      return;
    }
    mfaSetupVisible.value = false;
    mfaEnabled.value = true;
    const codes = res.data?.backupCodes ?? [];
    dialog.info({
      title: t('security.mfaEnabled'),
      content: codes.length ? t('security.backupCodes', codes.join('、')) : t('security.mfaEnabled'),
      positiveText: t('common.ok'),
    });
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('security.enableFailed'));
  } finally {
    mfaActivating.value = false;
  }
}

function openMfaDisable() {
  mfaCode.value = '';
  mfaDisableVisible.value = true;
}

async function disableMfa() {
  if (!mfaCode.value) {
    message.warning(t('common.codePlaceholder'));
    return;
  }
  mfaDisabling.value = true;
  try {
    const res = await cubeApi.user.mfaDisable(mfaCode.value);
    if (res.code !== 0) {
      message.error(res.message || t('security.disableFailed'));
      return;
    }
    mfaEnabled.value = false;
    mfaCode.value = '';
    mfaDisableVisible.value = false;
    message.success(t('security.mfaDisabled'));
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('security.disableFailed'));
  } finally {
    mfaDisabling.value = false;
  }
}

/** 绑定第三方：走 GET /Sso/Bind/{provider}?r=<当前页>，回跳后自动刷新 */
function bindPlatform(provider: string) {
  if (!provider) return;
  const returnUrl = window.location.origin + window.location.pathname;
  window.location.href = `/Sso/Bind/${encodeURIComponent(provider)}?r=${encodeURIComponent(returnUrl)}`;
}

async function unbind(row: Record<string, unknown>) {
  const provider = String(row.provider ?? '');
  if (!provider) return;
  try {
    const res = await cubeApi.user.unbind(provider);
    if (res.code !== 0) {
      message.error(res.message || t('security.unbindFailed'));
      return;
    }
    message.success(t('security.unbound'));
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('security.unbindFailed'));
  }
}

function closeAccount() {
  dialog.warning({
    title: t('account.closeTitle'),
    content: t('security.closeConfirm'),
    positiveText: t('notify.unregister'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      try {
        const res = await cubeApi.user.closeAccount();
        if (res.code !== 0) {
          message.error(res.message || t('security.closeFailed'));
          return;
        }
        cubeApi.tokenManager.clearToken();
        message.success(t('security.closed'));
        await router.push('/login');
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : t('security.closeFailed'));
      }
    },
  });
}

onMounted(() => {
  void load();
  void loadPasswordPolicy();
});

onBeforeUnmount(() => {
  if (contactTimer) clearInterval(contactTimer);
});
</script>

<style scoped>
.security-page {
  padding: 0 16px 16px;
  max-width: 1000px;
  margin: 0 auto;
}
.security-alert {
  margin-bottom: 12px;
}
.sso-password-note {
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  line-height: 1.5;
}
.verify-tag {
  margin-left: 8px;
}
.security-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bind-platforms {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bind-label {
  color: var(--n-text-color-3);
  font-size: 13px;
}
.danger-card {
  border-color: var(--n-error-color, #d03050);
}
</style>

