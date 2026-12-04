<template>
  <div class="rich-text-field">
    <n-tabs v-model:value="tab" size="small" type="segment">
      <n-tab-pane name="edit" :tab="isMarkdown ? 'Markdown' : 'HTML'">
        <n-input
          :value="String(value ?? '')"
          type="textarea"
          :disabled="disabled"
          :placeholder="t('search.enter', label ?? '')"
          :autosize="{ minRows: 6, maxRows: 14 }"
          @update:value="(v: string) => emit('update:value', v)"
        />
      </n-tab-pane>
      <n-tab-pane name="preview" :tab="t('field.preview')">
        <div class="rich-preview" v-html="previewHtml"></div>
      </n-tab-pane>
    </n-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { renderMarkdown } from '@/utils/markdown';
import { sanitizeHtml } from '@/utils/sanitize';
import { t } from '@/utils/i18n';

const props = defineProps<{
  value?: unknown;
  label?: string;
  disabled?: boolean;
  /** markdown 或 html */
  mode?: 'markdown' | 'html';
}>();

const emit = defineEmits<{
  (e: 'update:value', v: string): void;
}>();

const tab = ref('edit');
const isMarkdown = computed(() => props.mode === 'markdown');
const previewHtml = computed(() => {
  const text = String(props.value ?? '');
  if (!text) return `<span class="rich-empty">${t('common.empty')}</span>`;
  return isMarkdown.value ? renderMarkdown(text) : sanitizeHtml(text);
});
</script>

<style scoped>
.rich-text-field {
  width: 100%;
}
.rich-preview {
  min-height: 96px;
  padding: 12px;
  border: 1px solid var(--n-border-color);
  border-radius: 4px;
  background: var(--n-action-color, #f8f8f8);
  overflow: auto;
}
.rich-preview :deep(img) {
  max-width: 100%;
}
.rich-empty {
  color: var(--n-text-color-3);
}
</style>
