<template>
  <div class="error-page">
    <section class="status-card">
      <div class="status-top">
        <span class="status-code">403</span>
        <n-tag type="warning" size="small" :bordered="false">{{ t('status.forbiddenTag') }}</n-tag>
      </div>
      <h2 class="status-title">{{ t('status.forbiddenTitle') }}</h2>
      <p class="status-desc">{{ t('status.forbiddenDesc') }}</p>
      <dl class="status-meta">
        <div>
          <dt>{{ t('status.currentRoute') }}</dt>
          <dd class="mono">{{ route.fullPath }}</dd>
        </div>
        <div v-if="tenantHint">
          <dt>{{ t('当前租户') }}</dt>
          <dd>{{ tenantHint }}</dd>
        </div>
        <div>
          <dt>{{ t('status.advice') }}</dt>
          <dd>{{ t('status.forbiddenAdvice') }}</dd>
        </div>
      </dl>
      <n-space>
        <n-button v-if="canSwitchTenant" @click="router.push('/account/tenants')">{{ t('切换租户') }}</n-button>
        <n-button type="primary" @click="router.push('/home')">{{ t('common.backHome') }}</n-button>
        <n-button @click="router.back()">{{ t('common.backPrev') }}</n-button>
        <n-button quaternary @click="copyAddress">{{ t('status.copyAddress') }}</n-button>
      </n-space>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import { t } from '@/utils/i18n';
import { useUserStore } from '@/stores/user';
import { canSwitchFromDenied, deniedTenantHint } from '@/utils/tenantDenied';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const userStore = useUserStore();

// 多租户：提示与切换入口的判定抽到 utils/tenantDenied（提示受 TenantDeniedTip 控制，
// 切换入口不受它影响，否则关掉提示后用户就没有换租户的出口）
const tenantHint = computed(() => deniedTenantHint(userStore.userInfo));
const canSwitchTenant = computed(() => canSwitchFromDenied(userStore.userInfo));

function copyAddress() {
  void navigator.clipboard?.writeText(window.location.href);
  message.success(t('common.copied'));
}
</script>

<style scoped>
.error-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  padding: 24px;
}

.status-card {
  width: 720px;
  max-width: 100%;
  padding: 32px 36px 28px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.status-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-code {
  font-size: 56px;
  line-height: 1;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #f0a020;
  font-variant-numeric: tabular-nums;
}

.status-title {
  margin: 16px 0 8px;
  font-size: 20px;
}

.status-desc {
  margin: 0;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.7;
}

.status-meta {
  margin: 20px 0 24px;
  padding: 12px 16px;
  background: var(--n-action-color, #fafafc);
  border-radius: 6px;
  display: grid;
  gap: 8px;
}

.status-meta div {
  display: flex;
  gap: 12px;
  font-size: 12px;
}

.status-meta dt {
  flex: 0 0 72px;
  color: var(--text-3);
}

.status-meta dd {
  margin: 0;
  min-width: 0;
  word-break: break-all;
}

.mono {
  font-family: var(--n-font-family-mono, ui-monospace, Consolas, monospace);
}
</style>
