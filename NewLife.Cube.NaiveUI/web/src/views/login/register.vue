<template>
  <div class="register-wrap">
    <n-card class="register-card" :bordered="false">
      <div class="register-header">
        <h2>{{ t('register.accountTitle') }}</h2>
        <p v-if="siteConfig?.name" class="register-sub">{{ siteConfig.name }}</p>
      </div>

      <n-alert v-if="oauthMode" type="info" class="register-alert" :bordered="false">
        {{ t('register.oauthBindHint') }}
      </n-alert>
      <n-alert v-if="errorMessage" type="error" class="register-alert" :bordered="false">{{ errorMessage }}</n-alert>
      <n-alert v-if="pendingMessage" type="success" class="register-alert" :bordered="false">
        {{ pendingMessage }}
        <template #action>
          <n-button text type="primary" size="tiny" @click="router.push('/login')">{{ t('activate.goLogin') }}</n-button>
        </template>
      </n-alert>

      <n-radio-group v-if="!oauthMode && tabs.length > 1" v-model:value="activeTab" class="register-tabs">
        <n-radio-button v-for="tab in tabs" :key="tab.key" :value="tab.key">{{ tab.title }}</n-radio-button>
      </n-radio-group>

      <n-form :model="form" label-placement="top" @submit.prevent="onSubmit">
        <n-form-item v-if="needUsername" :label="t('login.username')">
          <n-input v-model:value="form.username" :readonly="oauthMode" :placeholder="t('login.usernamePlaceholder')" clearable />
        </n-form-item>

        <n-form-item v-if="needMailField" :label="t('login.email')" :required="mailRequired">
          <n-input v-model:value="form.email" :placeholder="t('account.emailPlaceholder')" clearable />
        </n-form-item>

        <n-form-item v-if="needMobileField" :label="t('login.sms')" :required="mobileRequired">
          <n-input v-model:value="form.mobile" :placeholder="t('account.mobilePlaceholder')" clearable />
        </n-form-item>

        <n-form-item v-if="activeTab === 'mobile' || activeTab === 'mail'" :label="t('login.code')">
          <n-input-group>
            <n-input v-model:value="form.code" :placeholder="t('common.codePlaceholder')" clearable />
            <n-button :disabled="countdown > 0" :loading="sending" @click="sendRegisterCode">
              {{ countdown > 0 ? t('login.resendAfter', countdown) : t('login.sendCode') }}
            </n-button>
          </n-input-group>
        </n-form-item>

        <n-form-item v-if="showCaptcha" :label="t('login.captcha')">
          <div class="captcha-row">
            <n-input v-model:value="captchaCode" :placeholder="t('login.captchaPlaceholder')" clearable class="captcha-input" />
            <div class="captcha-image" :title="t('login.captchaRefresh')" @click="loadCaptcha">
              <img v-if="captchaImageSrc" :src="captchaImageSrc" :alt="t('login.code')" />
              <span v-else v-html="captchaSvg"></span>
            </div>
          </div>
        </n-form-item>

        <n-form-item :label="t('login.password')">
          <n-input v-model:value="form.password" type="password" show-password-on="click" :placeholder="t('login.passwordPlaceholder')" />
        </n-form-item>

        <n-form-item :label="t('common.confirmPassword')">
          <n-input
            v-model:value="form.confirmPassword"
            type="password"
            show-password-on="click"
            :placeholder="t('register.confirmPlaceholder')"
          />
        </n-form-item>

        <n-form-item v-if="enableTenant" :label="t('login.tenantCode')">
          <n-input v-model:value="form.tenantCode" :placeholder="t('login.tenantPlaceholder')" clearable />
        </n-form-item>

        <n-form-item>
          <n-button type="primary" block attr-type="submit" :loading="loading">
            {{ oauthMode ? t('register.bindAndSignIn') : t('login.register') }}
          </n-button>
        </n-form-item>
      </n-form>

      <div class="register-footer-link">
        <span>{{ t('login.hasAccount') }}</span>
        <n-button text type="primary" @click="router.push('/login')">{{ t('activate.goLogin') }}</n-button>
      </div>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { AuthCategory, LoginConfig, SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';
import { saveTenant } from '@/utils/tenant';
import { resolveLoginTokens, saveLoginSession } from '@/utils/token';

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
  if (register?.password !== false) list.push({ key: 'password', title: t('register.modePassword') });
  if (register?.sms) list.push({ key: 'mobile', title: t('register.modeMobile') });
  if (register?.mail) list.push({ key: 'mail', title: t('register.modeMail') });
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
    message.warning(channel === 'Sms' ? t('account.mobilePlaceholder') : t('account.emailPlaceholder'));
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning(t('login.captchaPlaceholder'));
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
      errorMessage.value = res.message || t('register.codeSendFailed');
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    message.success(t('common.codeSent'));
    startCountdown();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : t('common.sendFailed');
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
      fail(t('login.usernamePlaceholder'));
      return;
    }
    if (mailRequired.value && !form.email) {
      fail(t('account.emailPlaceholder'));
      return;
    }
    if (mobileRequired.value && !form.mobile) {
      fail(t('account.mobilePlaceholder'));
      return;
    }
  }
  if (activeTab.value === 'mobile' && (!form.mobile || !form.code)) {
    fail(t('register.fillMobile'));
    return;
  }
  if (activeTab.value === 'mail' && (!form.email || !form.code)) {
    fail(t('register.fillMail'));
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    fail(t('login.captchaPlaceholder'));
    return;
  }

  loading.value = true;
  try {
    if (enableTenant.value && form.tenantCode) saveTenant(form.tenantCode);
    const res = await cubeApi.user.register(buildPayload() as any);
    const data = (res.data ?? {}) as Record<string, any>;
    if (res.code !== 0) {
      errorMessage.value = res.message || t('register.failed');
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    if (data.pendingActivation) {
      pendingMessage.value = t('register.successActivate');
      return;
    }
    const tokens = resolveLoginTokens(data);
    if (tokens.accessToken) {
      // 注册成功后端直接签发续期凭据：按响应授予资格，后续访问令牌过期可自动续期
      saveLoginSession(cubeApi.tokenManager, data, {
        remember: !!tokens.refreshToken,
        userName: form.username || channelAccount.value,
      });
      message.success(t('register.successSignedIn'));
      await router.push('/home');
      return;
    }
    message.success(t('register.success'));
    await router.push('/login');
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : t('register.failed');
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
    message.warning(t('register.oauthExpired'));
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
