<template>
  <div class="security-page">
    <n-spin :show="loading">
      <n-space vertical :size="16">
        <n-card title="账号安全">
          <n-descriptions :column="2" bordered size="small">
            <n-descriptions-item label="用户名">{{ profile?.name || '-' }}</n-descriptions-item>
            <n-descriptions-item label="角色">{{ profile?.roleName || '-' }}</n-descriptions-item>
            <n-descriptions-item label="邮箱">
              <span>{{ profile?.mail || '未绑定' }}</span>
              <n-tag v-if="profile?.mail" size="small" :type="profile.mailVerified ? 'success' : 'warning'" class="verify-tag">
                {{ profile.mailVerified ? '已验证' : '未验证' }}
              </n-tag>
            </n-descriptions-item>
            <n-descriptions-item label="手机">
              <span>{{ profile?.mobile || '未绑定' }}</span>
              <n-tag v-if="profile?.mobile" size="small" :type="profile.mobileVerified ? 'success' : 'warning'" class="verify-tag">
                {{ profile.mobileVerified ? '已验证' : '未验证' }}
              </n-tag>
            </n-descriptions-item>
          </n-descriptions>

          <n-divider title-placement="left">验证 / 更换联系方式</n-divider>
          <n-form :model="contactForm" label-placement="left" label-width="auto">
            <n-grid :cols="'1 s:4'" :x-gap="12" responsive="screen">
              <n-gi>
                <n-form-item label="渠道">
                  <n-select v-model:value="contactForm.channel" :options="channelOptions" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item label="新账号">
                  <n-input v-model:value="contactForm.account" placeholder="请输入邮箱或手机号" clearable />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item label="验证码">
                  <n-input-group>
                    <n-input v-model:value="contactForm.code" placeholder="验证码" clearable />
                    <n-button :disabled="contactCountdown > 0" @click="sendContactCode">
                      {{ contactCountdown > 0 ? `${contactCountdown}s` : '获取验证码' }}
                    </n-button>
                  </n-input-group>
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item>
                  <n-button type="primary" :loading="verifying" @click="verifyContact">提交验证</n-button>
                </n-form-item>
              </n-gi>
            </n-grid>
          </n-form>
        </n-card>

        <n-card title="修改密码">
          <n-alert v-if="passwordError" type="error" class="security-alert" :bordered="false">{{ passwordError }}</n-alert>
          <n-form :model="passwordForm" label-placement="top" @submit.prevent="changePassword">
            <n-grid :cols="'1 s:3'" :x-gap="16" responsive="screen">
              <n-gi>
                <n-form-item label="原密码">
                  <n-input
                    v-model:value="passwordForm.oldPassword"
                    type="password"
                    show-password-on="click"
                    placeholder="SSO 登录可留空"
                  />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item label="新密码">
                  <n-input v-model:value="passwordForm.newPassword" type="password" show-password-on="click" />
                </n-form-item>
              </n-gi>
              <n-gi>
                <n-form-item label="确认新密码">
                  <n-input v-model:value="passwordForm.newPassword2" type="password" show-password-on="click" />
                </n-form-item>
              </n-gi>
            </n-grid>
            <n-button type="primary" :loading="changing" @click="changePassword">修改密码</n-button>
          </n-form>
        </n-card>

        <n-card title="二步验证（MFA）">
          <n-space vertical>
            <n-alert v-if="!mfaAvailable" type="info" :bordered="false">站点未开放二步验证</n-alert>
            <template v-else>
              <div class="security-row">
                <span>状态：</span>
                <n-tag :type="mfaEnabled ? 'success' : 'default'" size="small">{{ mfaEnabled ? '已开启' : '未开启' }}</n-tag>
                <n-button v-if="!mfaEnabled" type="primary" size="small" @click="startMfaSetup">启用</n-button>
                <n-button v-else type="error" size="small" @click="openMfaDisable">禁用</n-button>
              </div>

              <n-modal v-model:show="mfaSetupVisible" preset="card" title="启用二步验证" style="width: 520px; max-width: 96vw">
                <n-alert type="info" :bordered="false" class="security-alert">
                  使用 Authenticator App 扫描或手动录入密钥后，输入第一个验证码完成启用
                </n-alert>
                <n-descriptions :column="1" bordered size="small">
                  <n-descriptions-item label="密钥">{{ mfaSecret }}</n-descriptions-item>
                  <n-descriptions-item label="二维码 URI">{{ mfaQrCodeUri }}</n-descriptions-item>
                </n-descriptions>
                <n-form :model="{}" label-placement="top" style="margin-top: 12px">
                  <n-form-item label="验证码">
                    <n-input v-model:value="mfaCode" placeholder="请输入 6 位验证码" clearable />
                  </n-form-item>
                </n-form>
                <template #footer>
                  <n-space justify="end">
                    <n-button @click="mfaSetupVisible = false">取消</n-button>
                    <n-button type="primary" :loading="mfaActivating" @click="activateMfa">确认启用</n-button>
                  </n-space>
                </template>
              </n-modal>

              <n-modal v-model:show="mfaDisableVisible" preset="card" title="禁用二步验证" style="width: 420px; max-width: 96vw">
                <n-form :model="{}" label-placement="top">
                  <n-form-item label="验证码">
                    <n-input v-model:value="mfaCode" placeholder="请输入当前验证码" clearable />
                  </n-form-item>
                </n-form>
                <template #footer>
                  <n-space justify="end">
                    <n-button @click="mfaDisableVisible = false">取消</n-button>
                    <n-button type="error" :loading="mfaDisabling" @click="disableMfa">确认禁用</n-button>
                  </n-space>
                </template>
              </n-modal>
            </template>
          </n-space>
        </n-card>

        <n-card title="第三方账号绑定">
          <n-empty v-if="!binds?.connects?.length" description="暂无已绑定账号" />
          <n-data-table v-else :columns="bindColumns" :data="binds.connects" :pagination="false" size="small" />
          <div v-if="binds?.oAuthItems?.length" class="bind-platforms">
            <span class="bind-label">可绑定平台：</span>
            <n-tag v-for="item in binds.oAuthItems" :key="item.name" type="primary" size="small">
              {{ item.nickName || item.name }}
            </n-tag>
          </div>
        </n-card>

        <n-card title="注销账号" class="danger-card">
          <n-alert type="error" :bordered="false">注销账号不可恢复：账号将被禁用，个性化数据将被清空</n-alert>
          <n-button type="error" style="margin-top: 12px" @click="closeAccount">注销账号</n-button>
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
import { validatePassword, validatePasswordConfirm } from '@/utils/password';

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
  { label: '邮箱', value: 'mail' },
  { label: '手机', value: 'sms' },
];

// 修改密码
const passwordForm = reactive({ oldPassword: '', newPassword: '', newPassword2: '' });
const passwordError = ref('');
const changing = ref(false);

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
  { title: '平台', key: 'provider' },
  { title: '昵称', key: 'nickName' },
  { title: '绑定时间', key: 'createTime' },
  {
    title: '操作',
    key: 'operations',
    width: 90,
    render: (row) =>
      h(
        NPopconfirm,
        { onPositiveClick: () => void unbind(row) as any },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny', type: 'error' }, { default: () => '解绑' }),
          default: () => '确认解绑该第三方账号？',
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
    message.error(ex instanceof Error ? ex.message : '安全信息加载失败');
  } finally {
    loading.value = false;
  }
}

async function sendContactCode() {
  if (!contactForm.account) {
    message.warning('请输入邮箱或手机号');
    return;
  }
  try {
    const res = await cubeApi.user.sendCode({
      channel: contactForm.channel === 'mail' ? 'Mail' : 'Sms',
      username: contactForm.account,
      action: 'bind',
    });
    if (res.code !== 0) {
      message.error(res.message || '发送失败');
      return;
    }
    message.success('验证码已发送');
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
    message.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

async function verifyContact() {
  if (!contactForm.account || !contactForm.code) {
    message.warning('请填写新账号与验证码');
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
      message.error(res.message || '验证失败');
      return;
    }
    message.success('联系方式已验证');
    contactForm.code = '';
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '验证失败');
  } finally {
    verifying.value = false;
  }
}

async function changePassword() {
  passwordError.value = '';
  const passwordRuleError = validatePassword(passwordForm.newPassword, config.value?.security);
  if (passwordRuleError) {
    passwordError.value = passwordRuleError;
    return;
  }
  const confirmError = validatePasswordConfirm(passwordForm.newPassword, passwordForm.newPassword2);
  if (confirmError) {
    passwordError.value = confirmError;
    return;
  }
  changing.value = true;
  try {
    const res = await cubeApi.user.changePassword({ ...passwordForm });
    if (res.code !== 0) {
      passwordError.value = res.message || '修改失败';
      return;
    }
    message.success('密码修改成功');
    passwordForm.oldPassword = '';
    passwordForm.newPassword = '';
    passwordForm.newPassword2 = '';
  } catch (ex) {
    passwordError.value = ex instanceof Error ? ex.message : '修改失败';
  } finally {
    changing.value = false;
  }
}

async function startMfaSetup() {
  try {
    const res = await cubeApi.user.mfaSetup();
    if (res.code !== 0 || !res.data) {
      message.error(res.message || '初始化失败');
      return;
    }
    mfaSecret.value = res.data.secret;
    mfaQrCodeUri.value = res.data.qrCodeUri;
    mfaCode.value = '';
    mfaSetupVisible.value = true;
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '初始化失败');
  }
}

async function activateMfa() {
  if (!mfaCode.value) {
    message.warning('请输入验证码');
    return;
  }
  mfaActivating.value = true;
  try {
    const res = await cubeApi.user.mfaActivate(mfaCode.value);
    if (res.code !== 0) {
      message.error(res.message || '启用失败');
      return;
    }
    mfaSetupVisible.value = false;
    mfaEnabled.value = true;
    const codes = res.data?.backupCodes ?? [];
    dialog.info({
      title: '二步验证已启用',
      content: codes.length ? `备用码（请妥善保存，每个只能使用一次）：${codes.join('、')}` : '二步验证已启用',
      positiveText: '知道了',
    });
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '启用失败');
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
    message.warning('请输入验证码');
    return;
  }
  mfaDisabling.value = true;
  try {
    const res = await cubeApi.user.mfaDisable(mfaCode.value);
    if (res.code !== 0) {
      message.error(res.message || '禁用失败');
      return;
    }
    mfaEnabled.value = false;
    mfaCode.value = '';
    mfaDisableVisible.value = false;
    message.success('二步验证已禁用');
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '禁用失败');
  } finally {
    mfaDisabling.value = false;
  }
}

async function unbind(row: Record<string, unknown>) {
  const provider = String(row.provider ?? '');
  if (!provider) return;
  try {
    const res = await cubeApi.user.unbind(provider);
    if (res.code !== 0) {
      message.error(res.message || '解绑失败');
      return;
    }
    message.success('已解绑');
    await load();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '解绑失败');
  }
}

function closeAccount() {
  dialog.warning({
    title: '注销账号',
    content: '注销后账号将被禁用且数据不可恢复，确认继续？',
    positiveText: '注销',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        const res = await cubeApi.user.closeAccount();
        if (res.code !== 0) {
          message.error(res.message || '注销失败');
          return;
        }
        cubeApi.tokenManager.clearToken();
        message.success('账号已注销');
        await router.push('/login');
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : '注销失败');
      }
    },
  });
}

onMounted(load);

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
