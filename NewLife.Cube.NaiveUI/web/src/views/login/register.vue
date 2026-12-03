<template>
  <div class="register-wrap">
    <n-card class="register-card" :bordered="false">
      <div class="register-header">
        <h2>注册账号</h2>
        <p v-if="siteConfig?.name" class="register-sub">{{ siteConfig.name }}</p>
      </div>

      <n-alert v-if="oauthMode" type="info" class="register-alert" :bordered="false">
        第三方账号首次登录，请补全密码完成本地账号创建
      </n-alert>
      <n-alert v-if="errorMessage" type="error" class="register-alert" :bordered="false">{{ errorMessage }}</n-alert>
      <n-alert v-if="pendingMessage" type="success" class="register-alert" :bordered="false">
        {{ pendingMessage }}
        <template #action>
          <n-button text type="primary" size="tiny" @click="router.push('/login')">去登录</n-button>
        </template>
      </n-alert>

      <n-radio-group v-if="!oauthMode && tabs.length > 1" v-model:value="activeTab" class="register-tabs">
        <n-radio-button v-for="tab in tabs" :key="tab.key" :value="tab.key">{{ tab.title }}</n-radio-button>
      </n-radio-group>

      <n-form :model="form" label-placement="top" @submit.prevent="onSubmit">
        <n-form-item v-if="needUsername" label="用户名">
          <n-input v-model:value="form.username" :readonly="oauthMode" placeholder="请输入用户名" clearable />
        </n-form-item>

        <n-form-item v-if="needMailField" label="邮箱" :required="mailRequired">
          <n-input v-model:value="form.email" placeholder="请输入邮箱" clearable />
        </n-form-item>

        <n-form-item v-if="needMobileField" label="手机号" :required="mobileRequired">
          <n-input v-model:value="form.mobile" placeholder="请输入手机号" clearable />
        </n-form-item>

        <n-form-item v-if="activeTab === 'mobile' || activeTab === 'mail'" label="验证码">
          <n-input-group>
            <n-input v-model:value="form.code" placeholder="请输入验证码" clearable />
            <n-button :disabled="countdown > 0" :loading="sending" @click="sendRegisterCode">
              {{ countdown > 0 ? `${countdown}s 后重发` : '获取验证码' }}
            </n-button>
          </n-input-group>
        </n-form-item>

        <n-form-item v-if="showCaptcha" label="图形验证码">
          <div class="captcha-row">
            <n-input v-model:value="captchaCode" placeholder="请输入图形验证码" clearable class="captcha-input" />
            <div class="captcha-image" title="点击刷新" @click="loadCaptcha">
              <img v-if="captchaImageSrc" :src="captchaImageSrc" alt="验证码" />
              <span v-else v-html="captchaSvg"></span>
            </div>
          </div>
        </n-form-item>

        <n-form-item label="密码">
          <n-input v-model:value="form.password" type="password" show-password-on="click" placeholder="请输入密码" />
        </n-form-item>

        <n-form-item label="确认密码">
          <n-input
            v-model:value="form.confirmPassword"
            type="password"
            show-password-on="click"
            placeholder="请再次输入密码"
          />
        </n-form-item>

        <n-form-item v-if="enableTenant" label="租户编码">
          <n-input v-model:value="form.tenantCode" placeholder="请输入租户编码" clearable />
        </n-form-item>

        <n-form-item>
          <n-button type="primary" block attr-type="submit" :loading="loading">
            {{ oauthMode ? '完成绑定并登录' : '立即注册' }}
          </n-button>
        </n-form-item>
      </n-form>

      <div class="register-footer-link">
        <span>已有账号？</span>
        <n-button text type="primary" @click="router.push('/login')">去登录</n-button>
      </div>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { AuthCategory, LoginConfig, SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';
import { saveTenant } from '@/utils/tenant';

const router = useRouter();
const route = useRoute();
const message = useMessage();

const activeTab = ref<'password' | 'mobile' | 'mail'>('password');
const oauthMode = ref(false);
const loading = ref(false);
const sending = ref(false);
const countdown = ref(0);
const errorMessage = ref('');
const pendingMessage = ref('');
const config = ref<LoginConfig | null>(null);
const siteConfig = ref<SiteConfig | null>(null);

// 图形验证码
const showCaptcha = ref(false);
const captchaId = ref('');
const captchaCode = ref('');
const captchaSvg = ref('');
const captchaImageSrc = ref('');

const form = reactive({
  username: '',
  email: '',
  mobile: '',
  code: '',
  password: '',
  confirmPassword: '',
  oauthToken: '',
  tenantCode: '',
});

let timer: ReturnType<typeof setInterval> | null = null;

const tabs = computed(() => {
  const register = config.value?.register;
  const list: Array<{ key: 'password' | 'mobile' | 'mail'; title: string }> = [];
  if (register?.password !== false) list.push({ key: 'password', title: '账号注册' });
  if (register?.sms) list.push({ key: 'mobile', title: '手机注册' });
  if (register?.mail) list.push({ key: 'mail', title: '邮箱注册' });
  return list;
});

const needUsername = computed(() => activeTab.value === 'password' || oauthMode.value);
const mailRequired = computed(() => config.value?.register?.requireMailVerify === true);
const mobileRequired = computed(() => config.value?.register?.requireMobileVerify === true);
const needMailField = computed(
  () => oauthMode.value || activeTab.value === 'password' || activeTab.value === 'mail' || mailRequired.value || !!form.email,
);
const needMobileField = computed(() => oauthMode.value || activeTab.value === 'mobile' || mobileRequired.value);
const enableTenant = computed(() => config.value?.enableTenant === true);
const channelAccount = computed(() => (activeTab.value === 'mobile' ? form.mobile : form.email));

function startCountdown() {
  if (timer) clearInterval(timer);
  countdown.value = 60;
  timer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 1000);
}

async function loadCaptcha() {
  try {
    const res = await cubeApi.user.getCaptcha();
    captchaId.value = res.data?.captchaId ?? '';
    const image = String(res.data?.image ?? '');
    if (image.startsWith('data:') || image.startsWith('/')) {
      captchaImageSrc.value = image;
      captchaSvg.value = '';
    } else {
      captchaImageSrc.value = '';
      captchaSvg.value = image;
    }
    captchaCode.value = '';
  } catch {
    /* ignore */
  }
}

async function sendRegisterCode() {
  const account = channelAccount.value;
  const channel = activeTab.value === 'mobile' ? 'Sms' : 'Mail';
  if (!account) {
    message.warning(channel === 'Sms' ? '请输入手机号' : '请输入邮箱');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning('请输入图形验证码');
    return;
  }
  sending.value = true;
  errorMessage.value = '';
  try {
    const res = await cubeApi.user.sendCode({
      channel,
      username: account,
      action: 'register',
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
    });
    if (res.code !== 0) {
      errorMessage.value = res.message || '验证码发送失败';
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    message.success('验证码已发送');
    startCountdown();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '发送失败';
  } finally {
    sending.value = false;
  }
}

function buildPayload(): Record<string, unknown> {
  const category: AuthCategory = oauthMode.value ? 'oauth' : activeTab.value === 'mobile' ? 'mobile' : activeTab.value === 'mail' ? 'mail' : '';
  const payload: Record<string, unknown> = {
    category,
    username: form.username || channelAccount.value,
    email: form.email || (activeTab.value === 'mail' ? form.email : undefined),
    mobile: form.mobile || (activeTab.value === 'mobile' ? form.mobile : undefined),
    code: form.code || undefined,
    password: form.password,
    confirmPassword: form.confirmPassword,
    oauthToken: oauthMode.value ? form.oauthToken : undefined,
    tenantCode: form.tenantCode || undefined,
  };
  if (showCaptcha.value) {
    payload.captchaId = captchaId.value;
    payload.captchaCode = captchaCode.value;
  }
  return payload;
}

async function onSubmit() {
  errorMessage.value = '';
  pendingMessage.value = '';

  function fail(text: string) {
    errorMessage.value = text;
    message.warning(text);
  }

  const passwordError = validatePassword(form.password, config.value?.security);
  if (passwordError) {
    fail(passwordError);
    return;
  }
  const confirmError = validatePasswordConfirm(form.password, form.confirmPassword);
  if (confirmError) {
    fail(confirmError);
    return;
  }
  if (!oauthMode.value && activeTab.value === 'password') {
    if (!form.username) {
      fail('请输入用户名');
      return;
    }
    if (mailRequired.value && !form.email) {
      fail('请输入邮箱');
      return;
    }
    if (mobileRequired.value && !form.mobile) {
      fail('请输入手机号');
      return;
    }
  }
  if (activeTab.value === 'mobile' && (!form.mobile || !form.code)) {
    fail('请填写手机号和验证码');
    return;
  }
  if (activeTab.value === 'mail' && (!form.email || !form.code)) {
    fail('请填写邮箱和验证码');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    fail('请输入图形验证码');
    return;
  }

  loading.value = true;
  try {
    if (enableTenant.value && form.tenantCode) saveTenant(form.tenantCode);
    const res = await cubeApi.user.register(buildPayload() as any);
    const data = (res.data ?? {}) as Record<string, any>;
    if (res.code !== 0) {
      errorMessage.value = res.message || '注册失败';
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    if (data.pendingActivation) {
      pendingMessage.value = '注册成功，请先完成邮箱/手机激活后再登录';
      return;
    }
    if (data.accessToken) {
      cubeApi.tokenManager.setToken(data.accessToken, data.expireIn);
      message.success('注册成功，已自动登录');
      await router.push('/home');
      return;
    }
    message.success('注册成功，请登录');
    await router.push('/login');
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '注册失败';
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  try {
    const [configRes, siteRes] = await Promise.all([cubeApi.user.getLoginConfig(), cubeApi.site.getSite().catch(() => null)]);
    config.value = configRes.data;
    siteConfig.value = siteRes?.data ?? null;
    form.tenantCode = configRes.data?.code ?? '';
    if (configRes.data?.register?.captcha) {
      showCaptcha.value = true;
      await loadCaptcha();
    }
    if (configRes.data?.register?.password === false) {
      if (configRes.data.register.sms) activeTab.value = 'mobile';
      else if (configRes.data.register.mail) activeTab.value = 'mail';
    }
  } catch {
    /* ignore */
  }

  const oauthToken = (route.query.oauthToken as string) || '';
  if (!oauthToken) return;
  oauthMode.value = true;
  form.oauthToken = oauthToken;
  try {
    const res = await cubeApi.user.getOAuthPendingInfo(oauthToken);
    form.username = res.data?.username || '';
    form.email = res.data?.email || '';
    form.mobile = res.data?.mobile || '';
  } catch {
    message.warning('OAuth 预填信息已过期，请重新发起登录');
  }
});
</script>

<style scoped>
.register-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #18a058 0%, #2080f0 100%);
}
.register-card {
  width: 480px;
  max-width: 94vw;
  border-radius: 8px;
}
.register-header {
  text-align: center;
  margin-bottom: 12px;
}
.register-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.register-sub {
  margin: 0;
  color: var(--n-text-color-3);
  font-size: 13px;
}
.register-alert {
  margin-bottom: 12px;
}
.register-tabs {
  margin-bottom: 12px;
}
.captcha-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.captcha-input {
  flex: 1;
}
.captcha-image {
  width: 108px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--n-border-color);
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
}
.captcha-image img,
.captcha-image svg {
  width: 100%;
  height: 100%;
}
.register-footer-link {
  text-align: center;
  margin-top: 8px;
  color: var(--n-text-color-3);
}
</style>
