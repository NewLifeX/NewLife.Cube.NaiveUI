<template>
  <div class="login-wrap" :style="backgroundStyle">
    <n-card class="login-card" :bordered="false">
      <div class="login-header">
        <img v-if="logoSrc" :src="logoSrc" class="login-logo" alt="" />
        <h2>{{ siteConfig?.name || '魔方管理平台' }}</h2>
        <p v-if="siteConfig?.loginTip" class="login-tip">{{ siteConfig.loginTip }}</p>
      </div>

      <n-alert v-if="pendingMessage" type="warning" class="login-alert" :bordered="false">
        {{ pendingMessage }}
        <template #action>
          <n-button text type="primary" size="tiny" @click="resendActivation">重新发送</n-button>
        </template>
      </n-alert>
      <n-alert v-if="errorMessage" type="error" class="login-alert" :bordered="false">{{ errorMessage }}</n-alert>

      <n-tabs v-model:value="activeTab" type="line" animated>
        <!-- 密码登录 -->
        <n-tab-pane v-if="passwordEnabled" name="password" tab="密码登录">
          <n-form :model="form" label-placement="top" @submit.prevent="handlePasswordLogin">
            <n-form-item label="用户名">
              <n-input v-model:value="form.username" placeholder="请输入用户名" clearable />
            </n-form-item>
            <n-form-item label="密码">
              <n-input
                v-model:value="form.password"
                type="password"
                show-password-on="click"
                placeholder="请输入密码"
                @keydown.enter.prevent="handlePasswordLogin"
              />
            </n-form-item>
            <n-form-item v-if="showCaptcha" label="验证码">
              <div class="captcha-row">
                <n-input v-model:value="captchaCode" placeholder="请输入验证码" clearable class="captcha-input" />
                <div class="captcha-image" title="点击刷新" @click="loadCaptcha">
                  <img v-if="captchaImageSrc" :src="captchaImageSrc" alt="验证码" />
                  <span v-else v-html="captchaSvg"></span>
                </div>
              </div>
            </n-form-item>
            <n-form-item v-if="enableTenant" label="租户编码">
              <n-input v-model:value="tenantCode" placeholder="请输入租户编码" clearable />
            </n-form-item>
            <n-form-item>
              <n-checkbox v-model:checked="remember">记住登录状态</n-checkbox>
            </n-form-item>
            <n-button type="primary" block attr-type="submit" :loading="loading">登录</n-button>
          </n-form>
        </n-tab-pane>

        <!-- 手机验证码登录 -->
        <n-tab-pane v-if="smsEnabled" name="sms" tab="手机验证码">
          <n-form :model="codeForm" label-placement="top">
            <n-form-item label="手机号">
              <n-input v-model:value="codeForm.username" placeholder="请输入手机号" clearable />
            </n-form-item>
            <n-form-item label="验证码">
              <n-input-group>
                <n-input v-model:value="codeForm.code" placeholder="请输入验证码" clearable />
                <n-button :disabled="smsCountdown > 0" @click="sendLoginCode('Sms')">
                  {{ smsCountdown > 0 ? `${smsCountdown}s 后重发` : '获取验证码' }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-button type="primary" block :loading="codeLoading" @click="handleCodeLogin('mobile')">登录</n-button>
          </n-form>
        </n-tab-pane>

        <!-- 邮箱验证码登录 -->
        <n-tab-pane v-if="mailEnabled" name="email" tab="邮箱验证码">
          <n-form :model="emailForm" label-placement="top">
            <n-form-item label="邮箱">
              <n-input v-model:value="emailForm.username" placeholder="请输入邮箱地址" clearable />
            </n-form-item>
            <n-form-item label="验证码">
              <n-input-group>
                <n-input v-model:value="emailForm.code" placeholder="请输入验证码" clearable />
                <n-button :disabled="mailCountdown > 0" @click="sendLoginCode('Mail')">
                  {{ mailCountdown > 0 ? `${mailCountdown}s 后重发` : '获取验证码' }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-button type="primary" block :loading="mailLoading" @click="handleCodeLogin('mail')">登录</n-button>
          </n-form>
        </n-tab-pane>
      </n-tabs>

      <!-- OAuth 第三方登录 -->
      <template v-if="oauthProviders.length">
        <n-divider>第三方登录</n-divider>
        <div class="oauth-list">
          <a
            v-for="provider in oauthProviders"
            :key="provider.name"
            class="oauth-item"
            :title="provider.nickName || provider.name"
            @click="oauthLogin(provider.name)"
          >
            <img v-if="provider.logo" :src="provider.logo" class="oauth-logo" :alt="provider.nickName || provider.name" />
            <span v-else class="oauth-fallback">{{ (provider.nickName || provider.name).charAt(0).toUpperCase() }}</span>
            <span class="oauth-name">{{ provider.nickName || provider.name }}</span>
          </a>
        </div>
      </template>

      <div v-if="registerEnabled" class="register-link">
        <span>还没有账号？</span>
        <n-button text type="primary" @click="router.push('/register')">立即注册</n-button>
      </div>

      <div v-if="forgotEnabled" class="forgot-link">
        <n-button text type="primary" @click="router.push('/forgot-password')">忘记密码？</n-button>
      </div>

      <div v-if="siteConfig?.copyright || siteConfig?.registration" class="login-footer">
        <div v-if="siteConfig?.copyright" v-html="siteConfig.copyright" class="login-copyright"></div>
        <div v-if="siteConfig?.registration">
          <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer">{{ siteConfig.registration }}</a>
        </div>
      </div>
    </n-card>

    <!-- MFA 二步验证 -->
    <n-modal v-model:show="mfaVisible" preset="card" title="二步验证" style="width: 420px; max-width: 96vw" :mask-closable="false">
      <n-alert v-if="mfaError" type="error" :bordered="false" class="login-alert">{{ mfaError }}</n-alert>
      <n-form :model="{}" label-placement="top">
        <n-form-item label="验证码">
          <n-input
            v-model:value="mfaCode"
            placeholder="请输入 Authenticator 验证码或备用码"
            clearable
            @keydown.enter.prevent="submitMfa"
          />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="mfaVisible = false">取消</n-button>
          <n-button type="primary" :loading="mfaLoading" @click="submitMfa">确定</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { LoginConfig, LoginResult, OAuthProvider, SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { useAppStore } from '@/stores/app';
import { saveTenant } from '@/utils/tenant';
import { resolveLoginRedirect } from '@/utils/redirect';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const appStore = useAppStore();

const form = reactive({ username: '', password: '' });
const codeForm = reactive({ username: '', code: '' });
const emailForm = reactive({ username: '', code: '' });
const loading = ref(false);
const codeLoading = ref(false);
const mailLoading = ref(false);
const smsCountdown = ref(0);
const mailCountdown = ref(0);
const activeTab = ref('password');
const oauthProviders = ref<OAuthProvider[]>([]);
const loginConfig = ref<LoginConfig | null>(null);
const siteConfig = ref<SiteConfig | null>(null);
const errorMessage = ref('');
const pendingMessage = ref('');
const pendingAccount = ref('');
const pendingChannel = ref('mail');
const remember = ref(false);
const tenantCode = ref('');

// 图形验证码
const showCaptcha = ref(false);
const captchaId = ref('');
const captchaSvg = ref('');
const captchaImageSrc = ref('');
const captchaCode = ref('');

// MFA
const mfaVisible = ref(false);
const mfaToken = ref('');
const mfaCode = ref('');
const mfaError = ref('');
const mfaLoading = ref(false);

const logoSrc = computed(() => siteConfig.value?.logo || '');
const backgroundStyle = computed(() =>
  siteConfig.value?.loginBackground ? { backgroundImage: `url(${siteConfig.value.loginBackground})`, backgroundSize: 'cover' } : {},
);
const passwordEnabled = computed(() => loginConfig.value?.login?.password !== false);
const smsEnabled = computed(() => loginConfig.value?.login?.sms === true);
const mailEnabled = computed(() => loginConfig.value?.login?.mail === true);
const registerEnabled = computed(() => loginConfig.value?.register?.enabled === true);
const forgotEnabled = computed(() => smsEnabled.value || mailEnabled.value);
const enableTenant = computed(() => loginConfig.value?.enableTenant === true);

onMounted(async () => {
  if (cubeApi.tokenManager.getToken()) {
    void router.replace(resolveLoginRedirect(route.query.redirect));
    return;
  }
  try {
    const [configRes, siteRes] = await Promise.all([cubeApi.user.getLoginConfig(), cubeApi.site.getSite().catch(() => null)]);
    loginConfig.value = configRes.data;
    siteConfig.value = siteRes?.data ?? null;
    if (siteRes?.data) appStore.setSiteConfig(siteRes.data);
    oauthProviders.value = configRes.data?.oauth ?? [];
    tenantCode.value = configRes.data?.code ?? '';

    if (configRes.data?.login?.password === false) {
      if (configRes.data.login.sms) activeTab.value = 'sms';
      else if (configRes.data.login.mail) activeTab.value = 'email';
    }
    if (configRes.data?.login?.captcha) {
      showCaptcha.value = true;
      await loadCaptcha();
    }
  } catch {
    /* 配置加载失败不阻塞登录 */
  }
});

async function loadCaptcha() {
  try {
    const res = await cubeApi.user.getCaptcha();
    const data = res.data;
    captchaId.value = data?.captchaId ?? '';
    const image = String(data?.image ?? '');
    if (image.startsWith('data:') || image.startsWith('/')) {
      captchaImageSrc.value = image;
      captchaSvg.value = '';
    } else {
      captchaImageSrc.value = '';
      captchaSvg.value = image;
    }
    captchaCode.value = '';
  } catch {
    /* 验证码获取失败时保持隐藏 */
  }
}

function handleLoginResult(res: { code: number; message?: string; data?: LoginResult | null }): boolean {
  const messageText = res.message ?? '';
  const data = (res.data ?? {}) as LoginResult & {
    mfaToken?: string;
    captchaRequired?: boolean;
    captchaId?: string;
    captchaImage?: string;
  };

  // 需要图形验证码
  if (data.captchaRequired || /CaptchaRequired/i.test(messageText)) {
    showCaptcha.value = true;
    if (data.captchaId) captchaId.value = data.captchaId;
    if (data.captchaImage) {
      const image = String(data.captchaImage);
      captchaImageSrc.value = image.startsWith('data:') || image.startsWith('/') ? image : '';
      captchaSvg.value = captchaImageSrc.value ? '' : image;
    } else {
      void loadCaptcha();
    }
    errorMessage.value = messageText || '请输入图形验证码';
    return false;
  }

  // MFA 二步验证
  const token = data.mfaToken ?? /mfa_required:(\S+)/.exec(messageText)?.[1];
  if (token) {
    mfaToken.value = token;
    mfaCode.value = '';
    mfaError.value = '';
    mfaVisible.value = true;
    return false;
  }

  // 待激活
  if (data.pendingActivation) {
    pendingMessage.value = '账号尚未激活，请先完成激活后再登录';
    pendingAccount.value = form.username || codeForm.username || emailForm.username;
    pendingChannel.value = (data.channels ?? [])[0] === 'sms' ? 'Sms' : 'Mail';
    return false;
  }

  if (res.code === 0 && data.accessToken) return true;

  if (showCaptcha.value) void loadCaptcha();
  errorMessage.value = messageText || '登录失败';
  message.error(errorMessage.value);
  return false;
}

async function finishLogin(): Promise<void> {
  message.success('登录成功');
  await router.push(resolveLoginRedirect(route.query.redirect));
}

async function handlePasswordLogin() {
  errorMessage.value = '';
  if (!form.username || !form.password) {
    message.warning('请输入用户名和密码');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning('请输入验证码');
    return;
  }
  loading.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const res = await cubeApi.user.loginWithPassword(form.username, form.password, {
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
      remember: remember.value,
    });
    if (res.data?.accessToken) cubeApi.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
    if (handleLoginResult(res)) await finishLogin();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '登录失败';
    message.error(errorMessage.value);
  } finally {
    loading.value = false;
  }
}

async function handleCodeLogin(category: 'mobile' | 'mail') {
  errorMessage.value = '';
  const data = category === 'mobile' ? codeForm : emailForm;
  const loadingRef = category === 'mobile' ? codeLoading : mailLoading;
  if (!data.username) {
    message.warning(category === 'mobile' ? '请输入手机号' : '请输入邮箱地址');
    return;
  }
  if (!data.code) {
    message.warning('请输入验证码');
    return;
  }
  loadingRef.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const res = await cubeApi.user.login({ username: data.username, password: data.code, category });
    if (res.data?.accessToken) cubeApi.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
    if (handleLoginResult(res)) await finishLogin();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '登录失败';
  } finally {
    loadingRef.value = false;
  }
}

async function submitMfa() {
  if (!mfaCode.value) {
    mfaError.value = '请输入验证码';
    return;
  }
  mfaLoading.value = true;
  mfaError.value = '';
  try {
    const res = await cubeApi.user.mfaVerify({ mfaToken: mfaToken.value, code: mfaCode.value });
    if (res.data?.accessToken) {
      cubeApi.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
      mfaVisible.value = false;
      await finishLogin();
      return;
    }
    mfaError.value = res.message || '验证码错误';
  } catch (ex) {
    mfaError.value = ex instanceof Error ? ex.message : '验证失败';
  } finally {
    mfaLoading.value = false;
  }
}

async function resendActivation() {
  if (!pendingAccount.value) return;
  try {
    await cubeApi.user.sendActivateCode(pendingChannel.value, pendingAccount.value);
    message.success('激活信息已发送');
    pendingMessage.value = '激活信息已发送，请查收后完成激活';
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

async function sendLoginCode(channel: 'Sms' | 'Mail') {
  const name = channel === 'Sms' ? codeForm.username : emailForm.username;
  if (!name) {
    message.warning(channel === 'Sms' ? '请输入手机号' : '请输入邮箱地址');
    return;
  }
  try {
    await cubeApi.user.sendCode({ channel, username: name, action: 'login' });
    message.success('验证码已发送');
    const countRef = channel === 'Sms' ? smsCountdown : mailCountdown;
    countRef.value = 60;
    const timer = setInterval(() => {
      countRef.value -= 1;
      if (countRef.value <= 0) clearInterval(timer);
    }, 1000);
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

function oauthLogin(name: string) {
  const redirect = resolveLoginRedirect(route.query.redirect);
  window.location.href = `/Sso/Login/${name}?r=${encodeURIComponent(window.location.origin + redirect)}`;
}
</script>

<style scoped>
.login-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #18a058 0%, #2080f0 100%);
}
.login-card {
  width: 460px;
  max-width: 94vw;
  border-radius: 8px;
}
.login-header {
  text-align: center;
  margin-bottom: 16px;
}
.login-logo {
  width: 52px;
  height: 52px;
  margin-bottom: 8px;
}
.login-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.login-tip {
  color: var(--n-text-color-3);
  font-size: 13px;
  margin: 0;
}
.login-alert {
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
.oauth-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  margin-top: 8px;
}
.oauth-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  color: inherit;
  text-decoration: none;
}
.oauth-item:hover .oauth-name {
  color: var(--n-primary-color);
}
.oauth-logo {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: contain;
}
.oauth-fallback {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--n-action-color, #f3f3f3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 600;
}
.oauth-name {
  font-size: 12px;
  margin-top: 4px;
  max-width: 56px;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.register-link {
  text-align: center;
  margin-top: 12px;
  font-size: 13px;
  color: var(--n-text-color-3);
}
.forgot-link {
  text-align: center;
  margin-top: 4px;
}
.login-footer {
  text-align: center;
  margin-top: 16px;
  font-size: 12px;
  color: var(--n-text-color-3);
}
.login-footer a {
  color: var(--n-text-color-3);
  text-decoration: none;
}
.login-footer a:hover {
  color: var(--n-primary-color);
}
</style>
