<template>
  <n-drawer v-model:show="visible" :width="320" placement="right">
    <n-drawer-content :title="t('nav.appearance')" closable>
      <n-space vertical :size="20">
        <section>
          <div class="setting-label">{{ t('nav.theme') }}</div>
          <n-radio-group :value="appStore.themeMode" @update:value="(value: string) => appStore.setThemeMode(value as any)">
            <n-space>
              <n-radio-button value="light">{{ t('nav.light') }}</n-radio-button>
              <n-radio-button value="dark">{{ t('nav.dark') }}</n-radio-button>
              <n-radio-button value="auto">{{ t('nav.auto') }}</n-radio-button>
            </n-space>
          </n-radio-group>
        </section>

        <section>
          <div class="setting-label">{{ t('nav.layout') }}</div>
          <n-radio-group :value="appStore.layoutMode" @update:value="(value: string) => appStore.setLayoutMode(value as any)">
            <n-space>
              <n-radio-button value="sider">{{ t('nav.side') }}</n-radio-button>
              <n-radio-button value="top">{{ t('nav.top') }}</n-radio-button>
            </n-space>
          </n-radio-group>
        </section>

        <section>
          <div class="setting-label">{{ t('nav.language') }}</div>
          <n-select :value="currentLanguage" :options="languageOptions" @update:value="onLanguageChange" />
          <div class="setting-hint">
            html lang = <code>{{ currentLanguage }}</code> · dir = <code>{{ isRtl ? 'rtl' : 'ltr' }}</code>
          </div>
        </section>

        <n-alert type="info" :bordered="false">
          {{ t('nav.appearance') }}：{{ t('nav.side') }} 228 / 64 · {{ t('nav.top') }} · RTL
        </n-alert>
      </n-space>
    </n-drawer-content>
  </n-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NDrawer, NDrawerContent, NRadioButton, NRadioGroup, NSelect, NSpace } from 'naive-ui';
import { clearPageMetaCache } from '@newlifex/cube';
import { useAppStore } from '@/stores/app';
import { I18N_LANGUAGES, currentLanguage, isRtl, languageLabel, setLanguage, t } from '@/utils/i18n';

const visible = defineModel<boolean>('show', { required: true });
const appStore = useAppStore();

const languageOptions = computed(() => {
  const site = appStore.siteConfig?.language?.options ?? [];
  const list = [...site.map((item) => ({ label: item.nativeName || item.englishName || item.name, value: item.name }))];
  for (const item of I18N_LANGUAGES) {
    if (!list.some((entry) => entry.value.toLowerCase() === item.name.toLowerCase())) {
      list.push({ label: item.nativeName, value: item.name });
    }
  }
  return list;
});

function onLanguageChange(value: string) {
  setLanguage(value);
  clearPageMetaCache();
}

void languageLabel;
</script>

<style scoped>
.setting-label {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
}

.setting-hint {
  margin-top: 8px;
  color: var(--text-4);
  font-size: 12px;
}
</style>
