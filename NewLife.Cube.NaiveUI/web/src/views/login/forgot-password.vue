<template>
  <div class="forgot-wrap">
    <n-card class="forgot-card" :bordered="false">
      <div class="forgot-header">
        <h2>重置密码</h2>
        <p v-if="siteConfig?.name" class="forgot-sub">{{ siteConfig.name }}</p>
      </div>

      <n-alert v-if="channels.length === 0" type="warning" :bordered="false">
        站点未开启短信或邮件通道，暂不支持自助重置密码，请联系管理员
      </n-alert>

      <n-form v-else-if="step === 'input'" :model="form" label-placement="top" @submit.prevent="onSendCode">
        <n-form-item label="手机号或邮箱">
          <n-input v-model:value="form.username" placeholder="请输入手机号或邮箱" clearable />
        </n-form-item>
        <n-form-item v-if="channels.length > 1" label="验证渠道">
          <n-radio-group v-model:value="form.channel">
            <n-radio-button v-for="channel in channels" :key="channel" :value="channel">
              {{ channel === 'Sms' ? '短信' : '邮箱' }}
            </n-radio-button>
          </n-radio-group>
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
        <n-alert v-if="error" type="error" :bordered="false" class="forgot-alert">{{ error }}</n-alert>
        <n-form-item>
          <n-button type="primary" block :loading="sending" @click="onSendCode">发送验证码</n-button>
        </n-form-item>
        <n-form-item>
          <n-button text type="primary" @click="router.push('/login')">返回登录</n-button>
        </n-form-item>
      </n-form>

      <n-form v-else :model="form" label-placement="top" @submit.prevent="onConfirmReset">
        <n-form-item label="验证码">
          <n-input-group>
            <n-input v-model:value="form.code" placeholder="请输入验证码" clearable />
            <n-button :disabled="countdown > 0" :loading="sending" @click="onSendCode">
              {{ countdown > 0 ? `${countdown}s` : '重新发送' }}
            </n-button>
          </n-input-group>
        </n-form-item>
        <n-form-item label="新密码">
          <n-input v-model:value="form.newPassword" type="password" show-password-on="click" placeholder="请输入新密码" />
        </n-form-item>
        <n-form-item label="确认密码">
          <n-input
            v-model:value="form.confirmPassword"
            type="password"
            show-password-on="click"
            placeholder="请再次输入新密码"
          />
        </n-form-item>
        <n-alert v-if="error" type="error" :bordered="false" class="forgot-alert">{{ error }}</n-alert>
        <n-form-item>
          <n-button type="primary" block :loading="submitting" @click="onConfirmReset">确认重置</n-button>
        </n-form-item>
        <n-form-item>
          <n-space :size="12">
            <n-button text type="primary" @click="onBack">上一步</n-button>
            <n-divider vertical />
            <n-button text type="primary" @click="router.push('/login')">返回登录</n-button>
          </n-space>
        </n-form-item>
      </n-form>
    </n-card>
  </div>
</template>

<script setup lang="ts">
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
    message.warning('请输入手机号或邮箱');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning('请输入图形验证码');
    return;
  }
  if (channels.value.length === 1) form.channel = channels.value[0];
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
      error.value = res.message || '发送失败，请稍后重试';
      if (showCaptcha.value) await loadCaptcha();
      return;
    }
    step.value = 'verify';
    startCountdown();
    message.success('验证码已发送');
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '发送失败，请稍后重试';
  } finally {
    sending.value = false;
  }
}

async function onConfirmReset() {
  if (!form.code) {
    error.value = '请输入验证码';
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
      error.value = res.message || '重置失败，请重试';
      return;
    }
    message.success('密码重置成功，请使用新密码登录');
    await router.push('/login');
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '重置失败，请重试';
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
