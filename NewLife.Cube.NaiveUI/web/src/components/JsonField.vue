<template>
  <div class="json-field">
    <n-input
      :value="String(value ?? '')"
      type="textarea"
      :disabled="disabled"
      :placeholder="t('field.jsonPlaceholder')"
      :autosize="{ minRows: 5, maxRows: 14 }"
      @update:value="onInput"
    />
    <div class="json-actions">
      <n-space :size="6">
        <n-button size="tiny" :disabled="disabled" @click="formatJson">{{ t('field.format') }}</n-button>
        <n-button size="tiny" :disabled="disabled" @click="compressJson">{{ t('admin.compress') }}</n-button>
      </n-space>
      <span v-if="error" class="json-error">{{ error }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { ref } from 'vue';

const props = defineProps<{
  value?: unknown;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:value', v: string): void;
}>();

const error = ref('');

function parse(): unknown {
  const text = String(props.value ?? '').trim();
  if (!text) return undefined;
  try {
    const parsed = JSON.parse(text);
    error.value = '';
    return parsed;
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('field.jsonInvalid');
    return undefined;
  }
}

function onInput(text: string) {
  emit('update:value', text);
  const trimmed = text.trim();
  if (!trimmed) {
    error.value = '';
    return;
  }
  try {
    JSON.parse(trimmed);
    error.value = '';
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('field.jsonInvalid');
  }
}

function formatJson() {
  const parsed = parse();
  if (parsed !== undefined) emit('update:value', JSON.stringify(parsed, null, 2));
}

function compressJson() {
  const parsed = parse();
  if (parsed !== undefined) emit('update:value', JSON.stringify(parsed));
}
</script>

<style scoped>
.json-field {
  width: 100%;
}
.json-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}
.json-error {
  color: var(--n-error-color, #d03050);
  font-size: 12px;
}
</style>
