<template>
  <n-dropdown
    v-if="!locked && options.length"
    trigger="click"
    :options="dropdownOptions"
    @select="onSelect"
  >
    <n-button quaternary class="language-switch" :title="currentLabel">
      <template #icon>
        <n-icon><LanguageOutline /></n-icon>
      </template>
    </n-button>
  </n-dropdown>
</template>

<script setup lang="ts">
import { computed, h } from 'vue';
import { NButton, NDropdown, NIcon, type DropdownOption } from 'naive-ui';
import { LanguageOutline } from '@vicons/ionicons5';
import { useAppStore } from '@/stores/app';
import { loadLanguage, saveLanguage } from '@/utils/language';

const appStore = useAppStore();

const language = computed(() => appStore.siteConfig?.language ?? null);
const locked = computed(() => !!language.value?.locked);
const options = computed(() => language.value?.options ?? []);

const currentLabel = computed(() => {
  const saved = loadLanguage();
  const current = saved || language.value?.current || language.value?.default || '';
  const hit = options.value.find((item) => item.name === current);
  return hit?.nativeName || current || '语言';
});

const dropdownOptions = computed<DropdownOption[]>(() => [
  { label: '跟随系统', key: '__auto__' },
  ...options.value.map((item) => ({
    label: item.nativeName || item.englishName || item.name,
    key: item.name,
  })),
]);

function onSelect(key: string) {
  saveLanguage(key === '__auto__' ? '' : key);
  // 菜单、元数据与运行时消息均由服务端按请求语言返回，刷新以重新拉取
  window.location.reload();
}

// 未使用但保留组件引用，避免按需导入失效
void NButton;
void NIcon;
void h;
</script>

<style scoped>
.language-switch {
  font-weight: 500;
}
</style>
