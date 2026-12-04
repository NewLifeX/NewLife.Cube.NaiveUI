<template>
  <span class="api-error-listener" aria-hidden="true" />
</template>

<script setup lang="ts">
/**
 * 全局 API 传输错误提示（J-03）。
 *
 * 401 由共享请求层跳登录；这里只处理 403 / 429 / 5xx / 网络错误，
 * 并对 1 秒内相同消息去重，避免并发请求刷屏。
 */
import { onBeforeUnmount, onMounted } from 'vue';
import { useMessage } from 'naive-ui';
import type { ResponseErrorInfo } from '@newlifex/cube';
import { t } from '@/utils/i18n';

const message = useMessage();
let lastText = '';
let lastAt = 0;

function onApiError(event: Event) {
  const info = (event as CustomEvent<ResponseErrorInfo>).detail;
  if (!info) return;

  let text = '';
  if (info.isNetwork) text = t('status.network');
  else if (info.status === 403) text = t('admin.permissionDenied');
  else if (info.status === 429) text = info.message || t('status.rateLimited');
  else if (info.status && info.status >= 500) text = info.description || t('status.serverError');
  else text = info.message || info.description;
  if (!text) return;

  const now = Date.now();
  if (text === lastText && now - lastAt < 1000) return;
  lastText = text;
  lastAt = now;
  if (info.status === 429 || (info.status && info.status >= 500)) message.warning(text);
  else message.error(text);
}

onMounted(() => window.addEventListener('cube:api-error', onApiError));
onBeforeUnmount(() => window.removeEventListener('cube:api-error', onApiError));
</script>

<style scoped>
.api-error-listener {
  display: none;
}
</style>
