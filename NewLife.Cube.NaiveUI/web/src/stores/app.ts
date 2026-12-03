import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import cubeApi from '@/api';
import { applyDarkMode, loadDarkMode, saveDarkMode } from '@/utils/theme';

export const useAppStore = defineStore('app', {
  state: () => ({
    collapsed: false,
    darkMode: loadDarkMode(),
    siteConfig: null as SiteConfig | null,
  }),
  actions: {
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
    },
    toggleDarkMode() {
      this.darkMode = !this.darkMode;
      applyDarkMode(this.darkMode);
      saveDarkMode(this.darkMode);
    },
    async fetchSiteConfig() {
      const res = await cubeApi.site.getSite();
      if (res.data) this.siteConfig = res.data;
    },
    setSiteConfig(config: SiteConfig | null) {
      this.siteConfig = config;
    },
  },
});
