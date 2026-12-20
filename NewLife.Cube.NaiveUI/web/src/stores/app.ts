import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { applyDarkMode, loadThemeMode, resolveDarkMode, saveThemeMode, systemPrefersDark, type ThemeMode } from '@/utils/theme';
import { loadLayoutMode, saveLayoutMode, type LayoutMode } from '@/utils/layout';
import { applySiteLanguage } from '@/utils/i18n';

export const useAppStore = defineStore('app', {
  state: () => ({
    collapsed: false,
    themeMode: loadThemeMode() as ThemeMode,
    darkMode: resolveDarkMode(loadThemeMode()),
    layoutMode: loadLayoutMode() as LayoutMode,
    siteConfig: null as SiteConfig | null,
  }),
  actions: {
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
    },
    setThemeMode(mode: ThemeMode) {
      this.themeMode = mode;
      saveThemeMode(mode);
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
  },
});
