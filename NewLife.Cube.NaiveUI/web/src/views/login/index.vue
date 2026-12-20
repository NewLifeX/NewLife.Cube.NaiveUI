<template>
  <div class="login-page" :style="backgroundStyle">
    <header class="login-topbar">
      <div class="login-brand">
        <img v-if="logoSrc" :src="logoSrc" class="brand-logo" alt="" />
        <span v-else class="brand-mark">魔</span>
        <div class="brand-text">
          <strong>{{ siteConfig?.name || t('common.appName') }}</strong>
          <span>NEWLIFE CUBE · NAIVE UI</span>
        </div>
      </div>
      <div class="login-lang">
        <LanguageSwitch />
      </div>
    </header>

    <main class="login-main">
      <section class="login-hero" aria-hidden="true">
        <span class="hero-badge"><i class="hero-dot" />{{ t('login.heroBadge') }}</span>
        <h1 class="hero-title">{{ t('login.heroTitle') }}</h1>
        <p class="hero-lead">{{ t('login.heroLead') }}</p>
        <ul class="hero-points">
          <li>
            <n-icon class="hero-check"><CheckmarkCircleOutline /></n-icon>
            <span><b>{{ t('login.heroPoint1Title') }}</b>{{ t('login.heroPoint1Desc') }}</span>
          </li>
          <li>
            <n-icon class="hero-check"><CheckmarkCircleOutline /></n-icon>
            <span><b>{{ t('login.heroPoint2Title') }}</b>{{ t('login.heroPoint2Desc') }}</span>
          </li>
          <li>
            <n-icon class="hero-check"><CheckmarkCircleOutline /></n-icon>
            <span><b>{{ t('login.heroPoint3Title') }}</b>{{ t('login.heroPoint3Desc') }}</span>
          </li>
        </ul>
        <dl class="hero-stats">
          <div>
            <dt>{{ languageCount }}</dt>
            <dd>{{ t('login.heroStatLanguages') }}</dd>
          </div>
          <div>
            <dt>6</dt>
            <dd>{{ t('login.heroStatPermissions') }}</dd>
          </div>
          <div>
            <dt>v{{ version }}</dt>
            <dd>{{ t('login.heroStatVersion') }}</dd>
          </div>
        </dl>
      </section>

      <section class="login-panel">
    <n-card class="login-card" :bordered="false">
      <div class="login-header">
        <img v-if="logoSrc" :src="logoSrc" class="login-logo" alt="" />
        <h2>{{ siteConfig?.name || t('common.appName') }}</h2>
        <p v-if="siteConfig?.loginTip" class="login-tip">{{ siteConfig.loginTip }}</p>
      </div>

      <n-alert v-if="ssoPending" type="info" class="login-alert" :bordered="false">{{ t('login.ssoPending') }}</n-alert>
      <n-alert v-if="pendingMessage" type="warning" class="login-alert" :bordered="false">
        {{ pendingMessage }}
        <template #action>
          <n-button text type="primary" size="tiny" @click="resendActivation">{{ t('login.resend') }}</n-button>
        </template>
      </n-alert>
      <n-alert v-if="errorMessage" type="error" class="login-alert" :bordered="false">{{ errorMessage }}</n-alert>

      <div v-if="tenantTip || showTenantSwitch" class="tenant-context">
        <n-alert v-if="tenantTip" type="info" :bordered="false" class="tenant-tip">{{ tenantTip }}</n-alert>
        <n-select
          v-if="showTenantSwitch"
          :value="currentTenantId"
          :options="tenantSelectOptions"
          size="small"
          :placeholder="t('login.tenantCode')"
          class="tenant-select"
          @update:value="handleTenantSwitch"
        />
      </div>

      <n-tabs v-model:value="activeTab" type="line" animated>
        <!-- 密码登录 -->
        <n-tab-pane v-if="passwordEnabled" name="password" :tab="t('login.passwordLogin')">
          <n-form :model="form" label-placement="top" @submit.prevent="handlePasswordLogin">
            <n-form-item :label="t('login.username')">
              <n-input v-model:value="form.username" :placeholder="t('search.enter', t('login.username'))" clearable />
            </n-form-item>
            <n-form-item :label="t('login.password')">
              <n-input
                v-model:value="form.password"
                type="password"
                show-password-on="click"
                :placeholder="t('search.enter', t('login.password'))"
                @keydown.enter.prevent="handlePasswordLogin"
              />
            </n-form-item>
            <n-form-item v-if="showCaptcha" :label="t('login.captcha')">
              <div class="captcha-row">
                <n-input v-model:value="captchaCode" :placeholder="t('search.enter', t('login.captcha'))" clearable class="captcha-input" />
                <div class="captcha-image" :title="t('login.captchaRefresh')" @click="loadCaptcha">
                  <img v-if="captchaImageSrc" :src="captchaImageSrc" :alt="t('login.code')" />
                  <span v-else v-html="captchaSvg"></span>
                </div>
              </div>
            </n-form-item>
            <n-form-item v-if="enableTenant && !showTenantSwitch" :label="t('login.tenantCode')">
              <n-input v-model:value="tenantCode" :placeholder="t('search.enter', t('login.tenantCode'))" clearable />
            </n-form-item>
            <n-form-item>
              <n-checkbox v-model:checked="remember">{{ t('login.remember') }}</n-checkbox>
            </n-form-item>
            <n-button type="primary" block attr-type="submit" :loading="loading">{{ t('login.submit') }}</n-button>
          </n-form>
        </n-tab-pane>

        <!-- 手机验证码登录 -->
        <n-tab-pane v-if="smsEnabled" name="sms" :tab="t('login.smsLogin')">
          <n-form :model="codeForm" label-placement="top">
            <n-form-item :label="t('login.sms')">
              <n-input v-model:value="codeForm.username" :placeholder="t('search.enter', t('login.sms'))" clearable />
            </n-form-item>
            <n-form-item :label="t('login.code')">
              <n-input-group>
                <n-input v-model:value="codeForm.code" :placeholder="t('search.enter', t('login.code'))" clearable />
                <n-button :disabled="smsCountdown > 0" @click="sendLoginCode('Sms')">
                  {{ smsCountdown > 0 ? t('login.resendAfter', smsCountdown) : t('login.sendCode') }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-button type="primary" block :loading="codeLoading" @click="handleCodeLogin('mobile')">{{ t('login.title') }}</n-button>
          </n-form>
        </n-tab-pane>

        <!-- 邮箱验证码登录 -->
        <n-tab-pane v-if="mailEnabled" name="email" :tab="t('login.mailLogin')">
          <n-form :model="emailForm" label-placement="top">
            <n-form-item :label="t('login.email')">
              <n-input v-model:value="emailForm.username" :placeholder="t('search.enter', t('login.email'))" clearable />
            </n-form-item>
            <n-form-item :label="t('login.code')">
              <n-input-group>
                <n-input v-model:value="emailForm.code" :placeholder="t('search.enter', t('login.code'))" clearable />
                <n-button :disabled="mailCountdown > 0" @click="sendLoginCode('Mail')">
                  {{ mailCountdown > 0 ? t('login.resendAfter', mailCountdown) : t('login.sendCode') }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-button type="primary" block :loading="mailLoading" @click="handleCodeLogin('mail')">{{ t('login.title') }}</n-button>
          </n-form>
        </n-tab-pane>
      </n-tabs>

      <!-- OAuth 第三方登录 -->
      <template v-if="oauthProviders.length">
        <n-divider>{{ t('login.thirdParty') }}</n-divider>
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
        <span>{{ t('login.noAccount') }}</span>
        <n-button text type="primary" @click="router.push('/register')">{{ t('login.register') }}</n-button>
      </div>

      <div v-if="forgotEnabled" class="forgot-link">
        <n-button text type="primary" @click="router.push('/forgot-password')">{{ t('login.forgot') }}</n-button>
      </div>

      <div v-if="siteConfig?.copyright || siteConfig?.registration" class="login-footer">
        <div v-if="siteConfig?.copyright" v-html="sanitizeHtml(siteConfig.copyright)" class="login-copyright"></div>
        <div v-if="siteConfig?.registration">
          <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer">{{ siteConfig.registration }}</a>
        </div>
      </div>
    </n-card>
      </section>
    </main>

    <!-- MFA 二步验证 -->
    <n-modal v-model:show="mfaVisible" preset="card" :title="t('login.mfaTitle')" style="width: 420px; max-width: 96vw" :mask-closable="false">
      <n-alert v-if="mfaError" type="error" :bordered="false" class="login-alert">{{ mfaError }}</n-alert>
      <n-form :model="{}" label-placement="top">
        <n-form-item :label="t('login.code')">
          <n-input
            v-model:value="mfaCode"
            :placeholder="t('login.mfaCode')"
            clearable
            @keydown.enter.prevent="submitMfa"
          />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="mfaVisible = false">{{ t('common.cancel') }}</n-button>
          <n-button type="primary" :loading="mfaLoading" @click="submitMfa">{{ t('common.confirm') }}</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import { CheckmarkCircleOutline } from '@vicons/ionicons5';
import type { LoginConfig, LoginResult, OAuthProvider, SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { useAppStore } from '@/stores/app';
import { saveTenant } from '@/utils/tenant';
import { resolveLoginRedirect } from '@/utils/redirect';
import { sanitizeHtml } from '@/utils/sanitize';
import { t, I18N_LANGUAGES } from '@/utils/i18n';
import { resolveLoginTokens, saveLoginSession } from '@/utils/token';
import LanguageSwitch from '@/components/LanguageSwitch.vue';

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
const selectedTenantId = ref<number | null>(null);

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
// MFA 是账密/验证码登录的第二步：沿用第一步的“记住我”选择与账号，成功后写入同一续期会话
const mfaRemember = ref(false);
const mfaAccount = ref('');

const logoSrc = computed(() => siteConfig.value?.logo || '');
const languageCount = I18N_LANGUAGES.length;
const version = computed(() => siteConfig.value?.version || '1.0');
const backgroundStyle = computed(() =>
  siteConfig.value?.loginBackground ? { backgroundImage: `url(${siteConfig.value.loginBackground})`, backgroundSize: 'cover' } : {},
);
const passwordEnabled = computed(() => loginConfig.value?.login?.password !== false);
const smsEnabled = computed(() => loginConfig.value?.login?.sms === true);
const mailEnabled = computed(() => loginConfig.value?.login?.mail === true);
const registerEnabled = computed(() => loginConfig.value?.register?.enabled === true);
const forgotEnabled = computed(() => smsEnabled.value || mailEnabled.value);
const enableTenant = computed(() => loginConfig.value?.enableTenant === true);
const tenantOptions = computed(() => loginConfig.value?.tenants ?? []);
const showTenantSwitch = computed(() => loginConfig.value?.loginTenantSwitch === true && tenantOptions.value.length > 0);
const currentTenantId = computed<number | null>(() => {
  if (selectedTenantId.value != null) return selectedTenantId.value;
  const code = loginConfig.value?.code;
  if (!code) return null;
  return tenantOptions.value.find((item) => item.code === code)?.id ?? null;
});
const currentTenantName = computed(() => {
  if (loginConfig.value?.tenantName) return loginConfig.value.tenantName;
  return tenantOptions.value.find((item) => item.id === currentTenantId.value)?.name || '';
});
const tenantSelectOptions = computed(() =>
  tenantOptions.value.map((item) => ({ label: item.name || item.code || `#${item.id}`, value: item.id })),
);
const tenantQuery = computed(() => {
  const value = route.query.tenant;
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === 'string' && text.trim() ? text.trim() : undefined;
});
// 已开启「登录页显示租户」且解析到租户时提示，避免用户进到默认租户而毫不知情
const tenantTip = computed(() => {
  const cfg = loginConfig.value;
  if (!cfg?.loginShowTenant || !currentTenantName.value) return '';
  return t('login.signingIn', currentTenantName.value);
});
const ssoPending = computed(() => route.query.ssoPending === '1');

async function loadLoginConfig(tenant?: string) {
  const [configRes, siteRes] = await Promise.all([
    tenant ? cubeApi.user.getLoginConfig(tenant) : cubeApi.user.getLoginConfig(),
    (tenant ? cubeApi.site.getSite(tenant) : cubeApi.site.getSite()).catch(() => null),
  ]);
  const cfg = configRes?.data ?? null;
  loginConfig.value = cfg;
  if (siteRes?.data) {
    siteConfig.value = siteRes.data;
    appStore.setSiteConfig(siteRes.data);
  }
  oauthProviders.value = cfg?.oauth ?? [];
  tenantCode.value = cfg?.code || tenant || '';
  if (cfg?.login?.password === false) {
    if (cfg.login.sms) activeTab.value = 'sms';
    else if (cfg.login.mail) activeTab.value = 'email';
  }
  showCaptcha.value = cfg?.login?.captcha === true;
  captchaCode.value = '';
  if (showCaptcha.value) {
    await loadCaptcha();
  } else {
    captchaId.value = '';
    captchaSvg.value = '';
    captchaImageSrc.value = '';
  }
}

function shouldAutoOAuth(): boolean {
  const cfg = loginConfig.value;
  return !!cfg && cfg.login?.password === false && (cfg.oauth?.length ?? 0) === 1;
}

function autoOAuthIfNeeded(): boolean {
  if (!shouldAutoOAuth()) return false;
  const name = loginConfig.value?.oauth?.[0]?.name;
  if (!name) return false;
  oauthLogin(name);
  return true;
}

async function handleTenantSwitch(tenantId: number | null) {
  if (tenantId == null || tenantId === currentTenantId.value) return;
  const previous = selectedTenantId.value ?? currentTenantId.value;
  const target = tenantOptions.value.find((item) => item.id === tenantId);
  const key = target?.code || String(tenantId);
  selectedTenantId.value = tenantId;
  try {
    await loadLoginConfig(key);
    errorMessage.value = '';
    void router.replace({ query: { ...route.query, tenant: key } });
    autoOAuthIfNeeded();
  } catch (ex) {
    selectedTenantId.value = previous;
    message.error(ex instanceof Error ? ex.message : t('tenant.switchFailed'));
  }
}

onMounted(async () => {
  if (cubeApi.tokenManager.getToken()) {
    await router.replace(resolveLoginRedirect(route.query.redirect));
    return;
  }
  try {
    await loadLoginConfig(tenantQuery.value);
    autoOAuthIfNeeded();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : t('login.loginFailed');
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

function handleLoginResult(
  res: { code: number; message?: string; data?: LoginResult | null },
  remember = false,
  account = '',
): boolean {
  const messageText = res.message ?? '';
  const data = (res.data ?? {}) as LoginResult & {
    mfaToken?: string;
    captchaRequired?: boolean;
    captchaId?: string;
    captchaImage?: string;
  };

  // 需要图形验证码
  if (res.code === -6 || data.captchaRequired || /CaptchaRequired/i.test(messageText)) {
    showCaptcha.value = true;
    if (data.captchaId) captchaId.value = data.captchaId;
    if (data.captchaImage) {
      const image = String(data.captchaImage);
      captchaImageSrc.value = image.startsWith('data:') || image.startsWith('/') ? image : '';
      captchaSvg.value = captchaImageSrc.value ? '' : image;
    } else {
      void loadCaptcha();
    }
    errorMessage.value = messageText || t('login.captchaPlaceholder');
    return false;
  }

  // MFA 二步验证
  const token = data.mfaToken ?? /mfa_required:(\S+)/.exec(messageText)?.[1];
  if (token) {
    mfaToken.value = token;
    mfaRemember.value = remember;
    mfaAccount.value = account;
    mfaCode.value = '';
    mfaError.value = '';
    mfaVisible.value = true;
    return false;
  }

  // 待激活
  if (data.pendingActivation) {
    pendingMessage.value = t('login.pendingActivation');
    pendingAccount.value = form.username || codeForm.username || emailForm.username;
    pendingChannel.value = (data.channels ?? [])[0] === 'sms' ? 'Sms' : 'Mail';
    return false;
  }

  if (res.code === 0 && resolveLoginTokens(data).accessToken) return true;

  if (showCaptcha.value) void loadCaptcha();
  errorMessage.value = messageText || t('login.loginFailed');
  message.error(errorMessage.value);
  return false;
}

async function finishLogin(): Promise<void> {
  message.success(t('login.loginSuccess'));
  await router.push(resolveLoginRedirect(route.query.redirect));
}

/** 登录异常 → 就地文案（错误 / 限流 / 锁定） */
function describeLoginError(ex: unknown): string {
  const status = (ex as { response?: { status?: number } })?.response?.status;
  const code = (ex as { code?: number })?.code;
  if (status === 429 || code === 429) return t('login.rateLimited', 60);
  if (status === 423 || status === 403) return t('login.locked');
  const text = ex instanceof Error ? ex.message : '';
  if (/locked|锁定/i.test(text)) return t('login.locked');
  if (/rate|频繁|too many/i.test(text)) return t('login.rateLimited', 60);
  return text || t('login.loginFailed');
}

async function handlePasswordLogin() {
  errorMessage.value = '';
  if (!form.username || !form.password) {
    message.warning(t('login.enterCredentials'));
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    message.warning(t('common.codePlaceholder'));
    return;
  }
  loading.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const account = form.username.trim();
    const res = await cubeApi.user.loginWithPassword(form.username, form.password, {
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
      remember: remember.value,
    });
    if (res.code === 0) {
      saveLoginSession(cubeApi.tokenManager, res.data, {
        remember: remember.value,
        userName: account,
      });
    }
    if (handleLoginResult(res, remember.value, account)) await finishLogin();
  } catch (ex) {
    errorMessage.value = describeLoginError(ex);
    message.error(errorMessage.value);
    if (showCaptcha.value) void loadCaptcha();
  } finally {
    loading.value = false;
  }
}

async function handleCodeLogin(category: 'mobile' | 'mail') {
  errorMessage.value = '';
  const data = category === 'mobile' ? codeForm : emailForm;
  const loadingRef = category === 'mobile' ? codeLoading : mailLoading;
  if (!data.username) {
    message.warning(category === 'mobile' ? t('account.mobilePlaceholder') : t('login.emailPlaceholder'));
    return;
  }
  if (!data.code) {
    message.warning(t('common.codePlaceholder'));
    return;
  }
  loadingRef.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const account = data.username.trim();
    // 验证码页签没有独立的“记住我”勾选框：与 Vue 皮肤一致，启用续期时按记住登录处理
    const res = await cubeApi.user.login({ username: data.username, password: data.code, category, remember: true });
    if (res.code === 0) {
      saveLoginSession(cubeApi.tokenManager, res.data, { remember: true, userName: account });
    }
    if (handleLoginResult(res, true, account)) await finishLogin();
  } catch (ex) {
    errorMessage.value = describeLoginError(ex);
    message.error(errorMessage.value);
  } finally {
    loadingRef.value = false;
  }
}

async function submitMfa() {
  if (!mfaCode.value) {
    mfaError.value = t('common.codePlaceholder');
    return;
  }
  mfaLoading.value = true;
  mfaError.value = '';
  try {
    const res = await cubeApi.user.mfaVerify({ mfaToken: mfaToken.value, code: mfaCode.value });
    if (
      res.code === 0 &&
      saveLoginSession(cubeApi.tokenManager, res.data, {
        remember: mfaRemember.value,
        userName: mfaAccount.value,
      })
    ) {
      mfaVisible.value = false;
      await finishLogin();
      return;
    }
    mfaError.value = res.message || t('login.captchaWrong');
  } catch (ex) {
    mfaError.value = ex instanceof Error ? ex.message : t('common.verifyFailed');
  } finally {
    mfaLoading.value = false;
  }
}

async function resendActivation() {
  if (!pendingAccount.value) return;
  try {
    await cubeApi.user.sendActivateCode(pendingChannel.value, pendingAccount.value);
    message.success(t('activate.sent'));
    pendingMessage.value = t('login.activationSent');
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.sendFailed'));
  }
}

async function sendLoginCode(channel: 'Sms' | 'Mail') {
  const name = channel === 'Sms' ? codeForm.username : emailForm.username;
  if (!name) {
    message.warning(channel === 'Sms' ? t('account.mobilePlaceholder') : t('login.emailPlaceholder'));
    return;
  }
  try {
    await cubeApi.user.sendCode({ channel, username: name, action: 'login' });
    message.success(t('common.codeSent'));
    const countRef = channel === 'Sms' ? smsCountdown : mailCountdown;
    countRef.value = 60;
    const timer = setInterval(() => {
      countRef.value -= 1;
      if (countRef.value <= 0) clearInterval(timer);
    }, 1000);
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.sendFailed'));
  }
}

function oauthLogin(name: string) {
  const redirect = resolveLoginRedirect(route.query.redirect);
  window.location.href = `/Sso/Login/${name}?source=front-end&redirect_uri=${encodeURIComponent(window.location.origin + redirect)}`;
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-page, #f5f7f9);
  position: relative;
  overflow-x: hidden;
}

.login-topbar {
  height: 64px;
  padding: 0 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-logo {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  object-fit: contain;
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--brand, #18a058);
  color: #fff;
  font-weight: 700;
  font-size: 16px;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.brand-text strong {
  font-size: 16px;
  color: var(--text-1, #1f2225);
}

.brand-text span {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--text-3, #767c82);
}

.login-lang {
  display: flex;
  align-items: center;
}

.login-main {
  flex: 1;
  width: 100%;
  max-width: 1160px;
  margin: 0 auto;
  padding: 8px 32px 48px;
  display: grid;
  grid-template-columns: minmax(0, 1.28fr) minmax(380px, 0.82fr);
  gap: 32px;
  align-items: center;
}

.login-hero {
  min-height: 580px;
  padding: 40px;
  border-radius: 12px;
  border: 1px solid #d9efe3;
  background:
    radial-gradient(circle at 88% 12%, rgba(24, 160, 88, 0.12) 0, transparent 26%),
    radial-gradient(circle at 8% 92%, rgba(32, 128, 240, 0.08) 0, transparent 24%),
    linear-gradient(160deg, #eaf8f0 0%, #f6fbf8 58%, #eef7ff 100%);
  display: flex;
  flex-direction: column;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(24, 160, 88, 0.12);
  color: #0c7a43;
  font-size: 12px;
  font-weight: 600;
}

.hero-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #18a058;
  box-shadow: 0 0 0 4px rgba(24, 160, 88, 0.16);
}

.hero-title {
  margin: 22px 0 12px;
  font-size: 36px;
  line-height: 1.28;
  letter-spacing: -0.01em;
  font-weight: 700;
  color: #17211b;
  max-width: 9.5em;
}

.hero-lead {
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: #4a5b51;
  max-width: 34em;
}

.hero-points {
  list-style: none;
  margin: 26px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.hero-points li {
  display: flex;
  gap: 10px;
  font-size: 13.5px;
  line-height: 1.7;
  color: #40534a;
}

.hero-points b {
  color: #17211b;
  font-weight: 600;
}

.hero-check {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: 18px;
  color: #18a058;
}

.hero-stats {
  margin: auto 0 0;
  padding-top: 30px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  border-top: 1px solid rgba(24, 160, 88, 0.16);
}

.hero-stats div {
  min-width: 0;
}

.hero-stats dt {
  font-size: 22px;
  font-weight: 700;
  color: #17211b;
  white-space: nowrap;
}

.hero-stats dd {
  margin: 2px 0 0;
  font-size: 12px;
  color: #6b7c73;
}

.login-panel {
  display: flex;
  justify-content: center;
}

.login-card {
  width: 460px;
  max-width: 100%;
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(23, 33, 27, 0.08);
}
.login-header {
  text-align: center;
  margin-bottom: 16px;
}
.login-logo {
  width: 44px;
  height: 44px;
  margin-bottom: 8px;
}
.login-header h2 {
  margin: 0 0 4px;
  font-size: 19px;
}
.login-tip {
  color: var(--n-text-color-3);
  font-size: 13px;
  margin: 0;
}
.login-alert {
  margin-bottom: 12px;
}
.tenant-context {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}
.tenant-select {
  width: 100%;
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

.login-page[style*='url('] .login-hero {
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
}

:global(html[data-theme='dark']) .login-hero {
  background:
    radial-gradient(circle at 88% 12%, rgba(99, 226, 183, 0.14) 0, transparent 26%),
    linear-gradient(160deg, #14211b 0%, #101a15 60%, #101820 100%);
  border-color: rgba(99, 226, 183, 0.24);
}

:global(html[data-theme='dark']) .hero-title,
:global(html[data-theme='dark']) .hero-points b,
:global(html[data-theme='dark']) .hero-stats dt {
  color: rgba(255, 255, 255, 0.94);
}

:global(html[data-theme='dark']) .hero-lead,
:global(html[data-theme='dark']) .hero-points li,
:global(html[data-theme='dark']) .hero-stats dd {
  color: rgba(255, 255, 255, 0.68);
}

:global(html[data-theme='dark']) .hero-badge {
  background: rgba(99, 226, 183, 0.16);
  color: #63e2b7;
}

:global(html[data-theme='dark']) .login-card {
  box-shadow: none;
}

@media (max-width: 991px) {
  .login-main {
    grid-template-columns: minmax(0, 1fr);
    max-width: 520px;
    padding: 8px 20px 40px;
  }

  .login-hero {
    display: none;
  }

  .login-topbar {
    padding: 0 20px;
  }
}

@media (max-width: 480px) {
  .login-main {
    padding: 4px 12px 32px;
  }

  .login-card {
    width: 100%;
  }

  .brand-text span {
    display: none;
  }
}
</style>


