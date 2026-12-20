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
import { detectBrowserLanguage } from '@/utils/language';
import {
  canSwitchLanguage,
  currentLanguage,
  languageLabel,
  resolveSelectableLanguages,
  setLanguage,
  t,
} from '@/utils/i18n';

const appStore = useAppStore();

const language = computed(() => appStore.siteConfig?.language ?? null);
const locked = computed(() => !canSwitchLanguage(appStore.siteConfig?.language));

/** 站点语言白名单收窄到当前皮肤已实现的词表，没有有效白名单时使用全部内建语言 */
const options = computed(() => resolveSelectableLanguages(appStore.siteConfig?.language));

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
