<template>
  <div class="forgot-wrap">
    <n-card class="forgot-card" :bordered="false">
      <div class="forgot-header">
        <h2>{{ t('forgot.resetTitle') }}</h2>
        <p v-if="siteConfig?.name" class="forgot-sub">{{ siteConfig.name }}</p>
      </div>

      <n-alert v-if="channels.length === 0" type="warning" :bordered="false">
        {{ t('forgot.channelDisabled') }}
      </n-alert>

      <n-form v-else-if="step === 'input'" :model="form" label-placement="top" @submit.prevent="onSendCode">
        <n-form-item :label="t('forgot.identifier')">
          <n-input v-model:value="form.username" :placeholder="t('forgot.identifierPlaceholder')" clearable />
        </n-form-item>
        <n-form-item v-if="channels.length > 1" :label="t('forgot.channel')">
          <n-radio-group v-model:value="form.channel">
            <n-radio-button v-for="channel in channels" :key="channel" :value="channel">
              {{ channel === 'Sms' ? t('notify.sms') : t('login.email') }}
            </n-radio-button>
          </n-radio-group>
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
        <n-alert v-if="error" type="error" :bordered="false" class="forgot-alert">{{ error }}</n-alert>
        <n-form-item>
          <n-button type="primary" block :loading="sending" @click="onSendCode">{{ t('common.sendCode') }}</n-button>
        </n-form-item>
        <n-form-item>
          <n-button text type="primary" @click="router.push('/login')">{{ t('login.back') }}</n-button>
        </n-form-item>
      </n-form>

      <n-form v-else :model="form" label-placement="top" @submit.prevent="onConfirmReset">
        <n-form-item :label="t('login.code')">
          <n-input-group>
            <n-input v-model:value="form.code" :placeholder="t('common.codePlaceholder')" clearable />
            <n-button :disabled="countdown > 0" :loading="sending" @click="onSendCode">
              {{ countdown > 0 ? `${countdown}s` : t('login.resend') }}
            </n-button>
          </n-input-group>
        </n-form-item>
        <n-form-item :label="t('security.newPassword')">
          <n-input v-model:value="form.newPassword" type="password" show-password-on="click" :placeholder="t('forgot.newPasswordPlaceholder')" />
        </n-form-item>
        <n-form-item :label="t('common.confirmPassword')">
          <n-input
            v-model:value="form.confirmPassword"
            type="password"
            show-password-on="click"
            :placeholder="t('forgot.confirmPlaceholder')"
          />
        </n-form-item>
        <n-alert v-if="error" type="error" :bordered="false" class="forgot-alert">{{ error }}</n-alert>
        <n-form-item>
          <n-button type="primary" block :loading="submitting" @click="onConfirmReset">{{ t('forgot.confirmReset') }}</n-button>
        </n-form-item>
        <n-form-item>
          <n-space :size="12">
            <n-button text type="primary" @click="onBack">{{ t('common.previous') }}</n-button>
            <n-divider vertical />
            <n-button text type="primary" @click="router.push('/login')">{{ t('login.back') }}</n-button>
          </n-space>
        </n-form-item>
      </n-form>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import { encryptPassword } from '@newlifex/cube';
import type { LoginConfig, SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';

const router = useRouter();
const message = useMessage();

const config = ref<LoginConfig | null>(null);
const siteConfig = ref<SiteConfig | null>(null);
const step = ref<'input' | 'verify'>('input');
const sending = ref(false);
const submitting = ref(false);
const countdown = ref(0);
const error = ref('');
const captchaId = ref('');
const captchaCode = ref('');
const captchaSvg = ref('');
const captchaImageSrc = ref('');
let timer: ReturnType<typeof setInterval> | null = null;

const form = reactive({
  username: '',
  channel: 'Sms' as 'Sms' | 'Mail',
  code: '',
  newPassword: '',
  confirmPassword: '',
});

const channels = computed(() => {
  const login = config.value?.login;
  const list: Array<'Sms' | 'Mail'> = [];
  if (login?.sms) list.push('Sms');
  if (login?.mail) list.push('Mail');
  return list;
});

const showCaptcha = computed(() => config.value?.login?.sendCode === true);

function startCountdown(seconds = 60) {
  if (timer) clearInterval(timer);
  countdown.value = seconds;
  timer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 1000);
}

async function loadCaptcha() {
  if (!showCaptcha.value) return;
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

async function onSendCode() {
  if (!form.username) {
    message.warning(t('forgot.identifierPlaceholder'));
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning(t('login.captchaPlaceholder'));
    return;
  }
  // 按账号格式自动选择渠道：邮箱 → 邮件，手机号 → 短信
  const account = form.username.trim();
  if (account.includes('@') && channels.value.includes('Mail')) form.channel = 'Mail';
  else if (/^1[3-9]\d{9}$/.test(account) && channels.value.includes('Sms')) form.channel = 'Sms';
  else if (channels.value.length === 1) form.channel = channels.value[0];
  else if (!channels.value.includes(form.channel)) {
    error.value = t('forgot.channelMismatch');
    return;
  }
  sending.value = true;
  error.value = '';
  try {
    const res = await cubeApi.user.sendCode({
      channel: form.channel,
      username: form.username,
      action: 'reset',
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
    });
    if (res.code !== 0) {
      error.value = res.message || t('forgot.sendFailed');
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    step.value = 'verify';
    startCountdown();
    message.success(t('common.codeSent'));
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('forgot.sendFailed');
  } finally {
    sending.value = false;
  }
}

async function onConfirmReset() {
  if (!form.code) {
    error.value = t('common.codePlaceholder');
    return;
  }
  const passwordError = validatePassword(form.newPassword, config.value?.security);
  if (passwordError) {
    error.value = passwordError;
    return;
  }
  const confirmError = validatePasswordConfirm(form.newPassword, form.confirmPassword);
  if (confirmError) {
    error.value = confirmError;
    return;
  }

  submitting.value = true;
  error.value = '';
  try {
    let finalPassword = form.newPassword;
    let finalConfirm = form.confirmPassword;
    let challengeId: string | undefined;
    try {
      const challenge = (await cubeApi.user.getChallenge()).data;
      if (challenge?.publicKey) {
        finalPassword = await encryptPassword(form.newPassword, challenge.publicKey);
        finalConfirm = await encryptPassword(form.confirmPassword, challenge.publicKey);
        challengeId = challenge.challengeId;
      }
    } catch {
      // 挑战接口不可用时降级明文
    }

    const res = await cubeApi.user.resetPassword({
      username: form.username,
      code: form.code,
      newPassword: finalPassword,
      confirmPassword: finalConfirm,
      challengeId,
    });
    if (res.code !== 0) {
      error.value = res.message || t('forgot.resetFailed');
      return;
    }
    message.success(t('forgot.resetSuccess'));
    await router.push('/login');
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('forgot.resetFailed');
  } finally {
    submitting.value = false;
  }
}

function onBack() {
  step.value = 'input';
  error.value = '';
  form.code = '';
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  countdown.value = 0;
}

onMounted(async () => {
  try {
    const [configRes, siteRes] = await Promise.all([cubeApi.user.getLoginConfig(), cubeApi.site.getSite().catch(() => null)]);
    config.value = configRes.data;
    siteConfig.value = siteRes?.data ?? null;
    if (channels.value.length === 1) form.channel = channels.value[0];
    await loadCaptcha();
  } catch {
    /* ignore */
  }
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<style scoped>
.forgot-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: var(--n-color, #fff);
}
.forgot-card {
  width: 440px;
  max-width: 94vw;
  padding: 8px;
}
.forgot-header {
  text-align: center;
  margin-bottom: 16px;
}
.forgot-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.forgot-sub {
  margin: 0;
  color: var(--n-text-color-3);
  font-size: 13px;
}
.forgot-alert {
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
</style>
