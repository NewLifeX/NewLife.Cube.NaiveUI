import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import {
  applyDarkMode,
  hasThemeModePreference,
  loadThemeMode,
  normalizeDefaultTheme,
  resolveDarkMode,
  saveThemeMode,
  systemPrefersDark,
  type ThemeMode,
} from '@/utils/theme';
import { loadLayoutMode, saveLayoutMode, type LayoutMode } from '@/utils/layout';
import { applySiteLanguage } from '@/utils/i18n';

export const useAppStore = defineStore('app', {
  state: () => ({
    collapsed: false,
    themeMode: loadThemeMode() as ThemeMode,
    darkMode: resolveDarkMode(loadThemeMode()),
    layoutMode: loadLayoutMode() as LayoutMode,
    skinSettingLoaded: false,
    siteConfig: null as SiteConfig | null,
  }),
  actions: {
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
    },
    setThemeMode(mode: ThemeMode, persist = true) {
      this.themeMode = mode;
      if (persist) saveThemeMode(mode);
      this.darkMode = mode === 'auto' ? systemPrefersDark() : mode === 'dark';
      applyDarkMode(this.darkMode);
    },
    toggleDarkMode() {
      this.setThemeMode(this.darkMode ? 'light' : 'dark');
    },
    setLayoutMode(mode: LayoutMode) {
      this.layoutMode = mode === 'top' ? 'top' : 'sider';
      saveLayoutMode(this.layoutMode);
    },
    async fetchSiteConfig() {
      const res = await cubeApi.site.getSite();
      if (res.data) this.setSiteConfig(res.data);
    },
    setSiteConfig(config: SiteConfig | null) {
      this.siteConfig = config;
      if (config?.language) applySiteLanguage(config.language);
    },
    /** 读取皮肤专属设置，仅当用户尚未手动选择主题时应用站点默认明暗主题 */
    async fetchSkinSetting() {
      if (this.skinSettingLoaded) return;
      this.skinSettingLoaded = true;
      try {
        const res = await cubeApi.client.get('/api/Admin/NaiveUI');
        const body = res?.data as Record<string, unknown> | undefined;
        const inner = (body?.data ?? body ?? {}) as Record<string, unknown>;
        const mode = normalizeDefaultTheme(inner.defaultTheme ?? inner.DefaultTheme);
        if (mode && !hasThemeModePreference()) this.setThemeMode(mode, false);
      } catch {
        /* 皮肤设置读取失败沿用浏览器主题偏好，不阻塞页面 */
      }
    },
  },
});
