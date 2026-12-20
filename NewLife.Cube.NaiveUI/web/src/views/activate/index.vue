<template>
  <div class="activate-wrap">
    <n-card class="activate-card" :bordered="false">
      <div class="activate-header">
        <h2>{{ t('activate.title') }}</h2>
        <p v-if="siteConfig?.name" class="activate-sub">{{ siteConfig.name }}</p>
      </div>

      <n-spin :show="linking">
        <n-result
          v-if="linkResult?.success"
          status="success"
          :title="linkResult.title"
          :description="linkResult.subtitle"
        >
          <template #footer>
            <n-button type="primary" @click="router.push('/login')">{{ t('activate.goLogin') }}</n-button>
          </template>
        </n-result>

        <template v-else>
          <n-alert v-if="linkResult && !linkResult.success" type="error" class="activate-alert" :bordered="false">
            {{ linkResult.subtitle }}
          </n-alert>
          <n-alert v-if="messageText" :type="success ? 'success' : 'error'" class="activate-alert" :bordered="false">
            {{ messageText }}
          </n-alert>
          <n-form :model="form" label-placement="top" @submit.prevent="activate">
            <n-form-item :label="t('activate.channel')">
              <n-radio-group v-model:value="form.channel">
                <n-radio-button value="mail">{{ t('login.email') }}</n-radio-button>
                <n-radio-button value="sms">{{ t('account.mobile') }}</n-radio-button>
              </n-radio-group>
            </n-form-item>
            <n-form-item :label="t('activate.account')">
              <n-input v-model:value="form.account" :placeholder="t('activate.accountPlaceholder')" clearable />
            </n-form-item>
            <n-form-item :label="t('login.code')">
              <n-input-group>
                <n-input v-model:value="form.code" :placeholder="t('common.codePlaceholder')" clearable />
                <n-button :disabled="countdown > 0" :loading="sending" @click="resend">
                  {{ countdown > 0 ? `${countdown}s` : t('login.sendCode') }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-form-item>
              <n-button type="primary" block :loading="activating" @click="activate">{{ t('activate.submit') }}</n-button>
            </n-form-item>
            <n-form-item>
              <n-button text type="primary" @click="router.push('/login')">{{ t('login.back') }}</n-button>
            </n-form-item>
          </n-form>
        </template>
      </n-spin>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const siteConfig = ref<SiteConfig | null>(null);
const linking = ref(false);
const linkResult = ref<{ success: boolean; title: string; subtitle: string } | null>(null);
const activating = ref(false);
const sending = ref(false);
const countdown = ref(0);
const success = ref(false);
const messageText = ref('');
let timer: ReturnType<typeof setInterval> | null = null;

const form = reactive({
  channel: 'mail' as 'mail' | 'sms',
  account: '',
  code: '',
});

async function activateByLink(token: string, account: string) {
  linking.value = true;
  try {
    const res = await cubeApi.user.activateByLink(token, account);
    const ok = res.code === 0 && !!res.data?.activated;
    linkResult.value = {
      success: ok,
      title: ok ? t('activate.success') : t('activate.failed'),
      subtitle: ok ? t('activate.successDesc') : res.message || t('activate.invalidLink'),
    };
  } catch (ex) {
    linkResult.value = { success: false, title: t('activate.failed'), subtitle: ex instanceof Error ? ex.message : t('activate.invalidLink') };
  } finally {
    linking.value = false;
  }
}

async function activate() {
  if (!form.account || !form.code) {
    message.warning(t('activate.fillAll'));
    return;
  }
  activating.value = true;
  messageText.value = '';
  try {
    const res = await cubeApi.user.activateByCode({ channel: form.channel, account: form.account, code: form.code });
    success.value = res.code === 0 && !!res.data?.activated;
    messageText.value = success.value ? t('activate.successDesc2') : res.message || t('activate.failed');
    if (success.value) {
      message.success(t('activate.success'));
      await router.push('/login');
    }
  } catch (ex) {
    success.value = false;
    messageText.value = ex instanceof Error ? ex.message : t('activate.failed');
  } finally {
    activating.value = false;
  }
}

async function resend() {
  if (!form.account) {
    message.warning(t('account.identifierPlaceholder'));
    return;
  }
  sending.value = true;
  try {
    const res = await cubeApi.user.sendActivateCode(form.channel, form.account);
    if (res.code !== 0) {
      message.error(res.message || t('common.sendFailed'));
      return;
    }
    message.success(t('activate.sent'));
    countdown.value = 60;
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      countdown.value -= 1;
      if (countdown.value <= 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.sendFailed'));
  } finally {
    sending.value = false;
  }
}

onMounted(async () => {
  try {
    const siteRes = await cubeApi.site.getSite().catch(() => null);
    siteConfig.value = siteRes?.data ?? null;
  } catch {
    /* ignore */
  }

  const token = String(route.query.token ?? '');
  const rawAccount = String(route.query.account ?? route.query.user ?? '');
  let account = rawAccount;
  try {
    account = decodeURIComponent(rawAccount);
  } catch {
    /* 非法编码按原文预填 */
  }
  form.account = account;
  form.channel = /^1[3-9]\d{9}$/.test(account) ? 'sms' : 'mail';
  if (token && account) await activateByLink(token, account);
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<style scoped>
.activate-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: var(--n-color, #fff);
}
.activate-card {
  width: 440px;
  max-width: 94vw;
}
.activate-header {
  text-align: center;
  margin-bottom: 16px;
}
.activate-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.activate-sub {
  margin: 0;
  color: var(--n-text-color-3);
  font-size: 13px;
}
.activate-alert {
  margin-bottom: 12px;
}
</style>
