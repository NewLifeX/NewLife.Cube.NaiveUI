<template>
  <n-config-provider :theme="theme" :theme-overrides="themeOverrides" :locale="locale" :date-locale="dateLocale">
    <n-dialog-provider>
      <n-notification-provider>
        <n-message-provider>
          <n-loading-bar-provider>
            <ApiErrorListener />
            <router-view />
          </n-loading-bar-provider>
        </n-message-provider>
      </n-notification-provider>
    </n-dialog-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, watchEffect } from 'vue';
import {
  arDZ,
  darkTheme,
  dateArDZ,
  dateEnUS,
  dateZhCN,
  dateZhTW,
  enUS,
  zhCN,
  zhTW,
  type GlobalThemeOverrides,
} from 'naive-ui';
import { useAppStore } from '@/stores/app';
import { applyDarkMode, systemPrefersDark } from '@/utils/theme';
import { currentLanguage } from '@/utils/i18n';
import ApiErrorListener from '@/components/ApiErrorListener.vue';

const appStore = useAppStore();
const theme = computed(() => (appStore.darkMode ? darkTheme : null));

const EN = { locale: enUS, dateLocale: dateEnUS };
const LOCALES = {
  'zh-CN': { locale: zhCN, dateLocale: dateZhCN },
  'zh-TW': { locale: zhTW, dateLocale: dateZhTW },
  'en-US': EN,
  'ar-SA': { locale: arDZ, dateLocale: dateArDZ },
  // 其余站点语言暂无 naive 语言包，统一回退英文，避免与界面词表（缺失时回退 en-US）混搭
  'ja-JP': EN,
  'ko-KR': EN,
  'de-DE': EN,
  'fr-FR': EN,
  'es-ES': EN,
  'pt-BR': EN,
  'ru-RU': EN,
} as const;

const activeLocale = computed(() => LOCALES[currentLanguage.value as keyof typeof LOCALES] ?? EN);
const locale = computed(() => activeLocale.value.locale);
const dateLocale = computed(() => activeLocale.value.dateLocale);

/** 设计令牌 → naive 主题覆盖（J-05）：主色、圆角、字号、控件高、浅色侧栏与表格 */
const themeOverrides = computed<GlobalThemeOverrides>(() => {
  const dark = appStore.darkMode;
  const primary = dark ? '#63e2b7' : '#18a058';
  const primaryHover = dark ? '#7decc8' : '#36ad6a';
  const primaryPressed = dark ? '#4fc79f' : '#0c7a43';
  return {
    common: {
      primaryColor: primary,
      primaryColorHover: primaryHover,
      primaryColorPressed: primaryPressed,
      primaryColorSuppl: primaryHover,
      borderRadius: '3px',
      borderRadiusSmall: '2px',
      fontSize: '14px',
      fontSizeSmall: '13px',
      fontSizeTiny: '12px',
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans", system-ui, sans-serif',
      fontFamilyMono: 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", "Courier New", monospace',
      heightMedium: '34px',
      heightSmall: '28px',
      heightLarge: '40px',
      textColorBase: dark ? 'rgba(255, 255, 255, 0.92)' : '#1f2225',
      textColor1: dark ? 'rgba(255, 255, 255, 0.92)' : '#1f2225',
      textColor2: dark ? 'rgba(255, 255, 255, 0.82)' : '#333639',
      textColor3: dark ? 'rgba(255, 255, 255, 0.52)' : '#767c82',
      borderColor: dark ? 'rgba(255, 255, 255, 0.16)' : '#e0e0e6',
      dividerColor: dark ? 'rgba(255, 255, 255, 0.09)' : '#efeff5',
      bodyColor: dark ? '#101014' : '#ffffff',
      cardColor: dark ? '#18181c' : '#ffffff',
      modalColor: dark ? '#18181c' : '#ffffff',
      popoverColor: dark ? '#18181c' : '#ffffff',
      tableColor: dark ? '#18181c' : '#ffffff',
      inputColor: dark ? '#18181c' : '#ffffff',
    },
    Layout: {
      siderColor: dark ? '#18181c' : '#ffffff',
      headerColor: dark ? '#18181c' : '#ffffff',
      color: dark ? '#101014' : '#f5f7f9',
      siderBorderColor: dark ? 'rgba(255, 255, 255, 0.09)' : '#efeff5',
    },
    Menu: {
      itemColorActive: dark ? 'rgba(99, 226, 183, 0.14)' : 'rgba(24, 160, 88, 0.1)',
      itemColorActiveHover: dark ? 'rgba(99, 226, 183, 0.2)' : 'rgba(24, 160, 88, 0.16)',
      itemColorActiveCollapsed: dark ? 'rgba(99, 226, 183, 0.14)' : 'rgba(24, 160, 88, 0.1)',
      itemTextColorActive: primary,
      itemTextColorActiveHover: primary,
      itemIconColorActive: primary,
      itemIconColorActiveHover: primary,
      borderRadius: '3px',
    },
    Card: {
      borderColor: dark ? 'rgba(255, 255, 255, 0.09)' : '#efeff5',
      borderRadius: '6px',
    },
    DataTable: {
      thColor: dark ? '#1f1f23' : '#fafafc',
      thTextColor: dark ? 'rgba(255, 255, 255, 0.72)' : '#4a4f55',
      thFontWeight: '600',
      tdColorHover: dark ? 'rgba(255, 255, 255, 0.06)' : '#f3f3f5',
      borderColor: dark ? 'rgba(255, 255, 255, 0.09)' : '#efeff5',
      borderRadius: '3px',
    },
    Tabs: {
      tabTextColorActiveLine: primary,
      tabTextColorHoverLine: primaryHover,
      barColor: primary,
      tabBorderColor: dark ? 'rgba(255, 255, 255, 0.09)' : '#efeff5',
    },
    Button: {
      borderRadiusMedium: '3px',
      borderRadiusSmall: '3px',
      borderRadiusTiny: '3px',
    },
    Tag: {
      borderRadius: '2px',
    },
    Input: {
      borderRadius: '3px',
    },
  };
});

// 跟随系统：系统主题变化时即时同步
let media: MediaQueryList | null = null;
function watchSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener?.('change', onSystemThemeChange);
}

function onSystemThemeChange() {
  if (appStore.themeMode !== 'auto') return;
  appStore.darkMode = systemPrefersDark();
  applyDarkMode(appStore.darkMode);
}

watchEffect(() => {
  appStore.darkMode = appStore.themeMode === 'auto' ? systemPrefersDark() : appStore.themeMode === 'dark';
  applyDarkMode(appStore.darkMode);
});

watchSystemTheme();

onBeforeUnmount(() => {
  media?.removeEventListener?.('change', onSystemThemeChange);
});
</script>
