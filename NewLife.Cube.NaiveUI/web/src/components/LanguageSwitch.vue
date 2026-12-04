<template>
  <n-dropdown v-if="!locked && options.length" trigger="click" :options="dropdownOptions" @select="onSelect">
    <n-button quaternary class="language-switch" :title="currentLabel" :aria-label="currentLabel">
      <template #icon>
        <n-icon><LanguageOutline /></n-icon>
      </template>
      <span class="language-label">{{ currentLabel }}</span>
    </n-button>
  </n-dropdown>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NButton, NDropdown, NIcon, type DropdownOption } from 'naive-ui';
import { LanguageOutline } from '@vicons/ionicons5';
import { clearPageMetaCache } from '@newlifex/cube';
import { useAppStore } from '@/stores/app';
import { detectBrowserLanguage, normalizeLanguageCode } from '@/utils/language';
import { I18N_LANGUAGES, currentLanguage, languageLabel, setLanguage, t } from '@/utils/i18n';

const appStore = useAppStore();

const language = computed(() => appStore.siteConfig?.language ?? null);
const locked = computed(() => !!language.value?.locked);

/** 站点语言优先，补齐内建语言以便演示即时切换与 RTL */
const options = computed(() => {
  const site = language.value?.options ?? [];
  const result = [...site];
  for (const item of I18N_LANGUAGES) {
    if (!result.some((entry) => normalizeLanguageCode(entry.name) === normalizeLanguageCode(item.name))) {
      result.push(item);
    }
  }
  return result;
});

const currentLabel = computed(() => languageLabel(currentLanguage.value || language.value?.default || ''));

const dropdownOptions = computed<DropdownOption[]>(() => [
  { label: t('nav.systemDefault'), key: '__auto__' },
  ...options.value.map((item) => ({
    label: item.nativeName || item.englishName || item.name,
    key: item.name,
  })),
]);

function onSelect(key: string) {
  const next = key === '__auto__' ? detectBrowserLanguage() : key;
  setLanguage(next);
  clearPageMetaCache();
}
</script>

<style scoped>
.language-switch {
  font-weight: 500;
}

.language-label {
  margin-inline-start: 4px;
  font-size: 13px;
}

@media (max-width: 767px) {
  .language-label {
    display: none;
  }
}
</style>
