<template>
  <div class="activate-wrap">
    <n-card class="activate-card" :bordered="false">
      <div class="activate-header">
        <h2>账号激活</h2>
        <p v-if="siteConfig?.name" class="activate-sub">{{ siteConfig.name }}</p>
      </div>

      <n-spin :show="linking">
        <n-result
          v-if="linkResult"
          :status="linkResult.success ? 'success' : 'error'"
          :title="linkResult.title"
          :description="linkResult.subtitle"
        >
          <template #footer>
            <n-button type="primary" @click="router.push('/login')">去登录</n-button>
          </template>
        </n-result>

        <template v-else>
          <n-alert v-if="messageText" :type="success ? 'success' : 'error'" class="activate-alert" :bordered="false">
            {{ messageText }}
          </n-alert>
          <n-form :model="form" label-placement="top" @submit.prevent="activate">
            <n-form-item label="激活渠道">
              <n-radio-group v-model:value="form.channel">
                <n-radio-button value="mail">邮箱</n-radio-button>
                <n-radio-button value="sms">手机</n-radio-button>
              </n-radio-group>
            </n-form-item>
            <n-form-item label="邮箱或手机号">
              <n-input v-model:value="form.account" placeholder="请输入注册时使用的邮箱或手机号" clearable />
            </n-form-item>
            <n-form-item label="验证码">
              <n-input-group>
                <n-input v-model:value="form.code" placeholder="请输入验证码" clearable />
                <n-button :disabled="countdown > 0" :loading="sending" @click="resend">
                  {{ countdown > 0 ? `${countdown}s` : '获取验证码' }}
                </n-button>
              </n-input-group>
            </n-form-item>
            <n-form-item>
              <n-button type="primary" block :loading="activating" @click="activate">激活账号</n-button>
            </n-form-item>
            <n-form-item>
              <n-button text type="primary" @click="router.push('/login')">返回登录</n-button>
            </n-form-item>
          </n-form>
        </template>
      </n-spin>
    </n-card>
  </div>
</template>

<script setup lang="ts">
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
      title: ok ? '激活成功' : '激活失败',
      subtitle: ok ? '账号已激活，请使用新账号登录' : res.message || '激活链接无效或已过期',
    };
  } catch (ex) {
    linkResult.value = { success: false, title: '激活失败', subtitle: ex instanceof Error ? ex.message : '激活链接无效或已过期' };
  } finally {
    linking.value = false;
  }
}

async function activate() {
  if (!form.account || !form.code) {
    message.warning('请填写邮箱/手机号与验证码');
    return;
  }
  activating.value = true;
  messageText.value = '';
  try {
    const res = await cubeApi.user.activateByCode({ channel: form.channel, account: form.account, code: form.code });
    success.value = res.code === 0 && !!res.data?.activated;
    messageText.value = success.value ? '激活成功，请使用该账号登录' : res.message || '激活失败';
    if (success.value) {
      message.success('激活成功');
      await router.push('/login');
    }
  } catch (ex) {
    success.value = false;
    messageText.value = ex instanceof Error ? ex.message : '激活失败';
  } finally {
    activating.value = false;
  }
}

async function resend() {
  if (!form.account) {
    message.warning('请输入邮箱或手机号');
    return;
  }
  sending.value = true;
  try {
    const res = await cubeApi.user.sendActivateCode(form.channel, form.account);
    if (res.code !== 0) {
      message.error(res.message || '发送失败');
      return;
    }
    message.success('激活信息已发送');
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
    message.error(ex instanceof Error ? ex.message : '发送失败');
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
  const account = String(route.query.account ?? route.query.user ?? '');
  form.account = account;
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
