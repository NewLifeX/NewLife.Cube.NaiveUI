import { createApp } from 'vue';
import { createPinia } from 'pinia';
import naive, { darkTheme } from 'naive-ui';
import App from './App.vue';
import router from './router';
import cubeApi from '@/api';
import { applySsoFragment, parseSsoFragment } from '@/utils/token';
import { applyDarkMode, loadDarkMode } from '@/utils/theme';
import { buildLoginLocation, isAuthPath } from '@/utils/redirect';
import { applyDocumentLanguage } from '@/utils/language';
import { currentLanguage } from '@/utils/i18n';
import '@/styles/index.css';
// 注册内置字段/工具栏渲染器（C-13）
import '@/utils/renderers';

applyDarkMode(loadDarkMode());
applyDocumentLanguage(currentLanguage.value);

// SSO 回跳：后端成功登录后重定向到 `/#token=xxx&refresh_token=yyy&u=用户名`，
// 提取凭据并保存（带 refresh_token 与 u 时授予续期资格）后清理地址。
const ssoCredentials = applySsoFragment(cubeApi.tokenManager, window.location.hash);
if (ssoCredentials) {
  try {
    const clean = window.location.pathname + window.location.search;
    window.history.replaceState(null, '', clean);
  } catch {
    /* 地址清理失败不影响登录态 */
  }
}

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.use(naive);

// 令牌失效：共享请求层触发 cube:unauthorized，统一回到登录页并保留回跳地址
window.addEventListener('cube:unauthorized', () => {
  if (isAuthPath(window.location.pathname)) return;
  const target = buildLoginLocation(window.location.pathname + window.location.search);
  void router.push(target);
});

app.mount('#app');

// 路由就绪后再次清理 SSO 回跳片段：首次 replaceState 可能被路由导航带回 /home#token=…
void router.isReady().then(() => {
  if (!parseSsoFragment(window.location.hash)) return;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    /* 地址清理失败不影响登录态 */
  }
});

// 供暗色主题样式与调试使用
void darkTheme;
