<template>
  <div class="cron-editor" :class="{ 'is-disabled': disabled }">
    <!-- 常用模板：一键套用整条表达式 -->
    <div class="cron-presets">
      <n-tag
        v-for="preset in presets"
        :key="preset.value"
        class="cron-preset"
        size="small"
        :type="current === preset.value ? 'primary' : 'default'"
        :bordered="current !== preset.value"
        :disabled="disabled"
        @click="applyPreset(preset.value)"
      >
        {{ t(preset.key) }}
      </n-tag>
    </div>

    <!-- 六段输入：秒 分 时 日 月 周 -->
    <div class="cron-segments">
      <div v-for="(name, index) in segments.name" :key="name" class="cron-segment">
        <label>{{ t(`cron.seg.${name}`) }}</label>
        <n-input
          :value="parts[index]"
          :disabled="disabled"
          :placeholder="ranges[index]"
          size="small"
          @update:value="(value: string) => onSegmentInput(index, value)"
        />
      </div>
    </div>

    <!-- 原始表达式：可直接粘贴 -->
    <n-input
      :value="text"
      :disabled="disabled"
      :placeholder="placeholder || t('cron.placeholder')"
      class="cron-raw"
      @update:value="(value: string) => commit(value)"
    >
      <template #prefix>{{ t('cron.expression') }}</template>
    </n-input>

    <!-- 人话预览 / 段数提示 -->
    <p v-if="summary" class="cron-summary">{{ summary }}</p>
    <p v-else-if="text && !complete" class="cron-warning">{{ t('cron.incomplete') }}</p>
  </div>
</template>

<script setup lang="ts">
/**
 * Cron 表达式编辑器（SPA-34r，字段 `itemType=cron`）。
 *
 * 三种用法叠加：常用模板一键套用、六段分别输入、把当前表达式翻译成人话。
 * 星期允许 `MON` 这类英文缩写，提交前统一归一为数字。
 * 解析与文案生成放在 `utils/cron`，组件只负责交互。
 */
import { computed, ref, watch } from 'vue';
import { NInput, NTag } from 'naive-ui';
import { t } from '@/utils/i18n';
import {
  CRON_PRESETS,
  CRON_RANGES,
  CRON_SEGMENTS,
  describeCron,
  isCronComplete,
  normalizeCron,
  splitCron,
} from '@/utils/cron';

const props = withDefaults(
  defineProps<{
    value?: string | null;
    disabled?: boolean;
    placeholder?: string;
  }>(),
  { value: '', disabled: false, placeholder: '' },
);

const emit = defineEmits<{
  (e: 'update:value', value: string): void;
}>();

const presets = CRON_PRESETS;
const segments = { name: CRON_SEGMENTS } as const;
const ranges = computed(() => CRON_SEGMENTS.map((name) => CRON_RANGES[name]));

const text = ref('');

watch(
  () => props.value,
  (value) => {
    const next = value ?? '';
    if (next !== text.value) text.value = next;
  },
  { immediate: true },
);

/** 拆段后固定六项，缺失补 `*` */
const parts = computed(() => splitCron(text.value));
const complete = computed(() => isCronComplete(text.value));
const summary = computed(() => describeCron(text.value));
/** 当前表达式（用于模板高亮） */
const current = computed(() => normalizeCron(text.value));

function commit(value: string) {
  const next = normalizeCron(value);
  text.value = next;
  emit('update:value', next);
}

function onSegmentInput(index: number, value: string) {
  if (props.disabled) return;
  const next = [...parts.value];
  next[index] = (value ?? '').trim() || '*';
  commit(next.join(' '));
}

function applyPreset(value: string) {
  if (props.disabled) return;
  commit(value);
}
</script>

<style scoped>
.cron-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.cron-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cron-preset {
  cursor: pointer;
}

.cron-segments {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

.cron-segment {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cron-segment label {
  color: var(--text-3);
  font-size: 12px;
}

.cron-summary {
  margin: 0;
  color: var(--text-2);
  font-size: 12px;
}

.cron-warning {
  margin: 0;
  color: #d03050;
  font-size: 12px;
}

.is-disabled .cron-preset {
  cursor: not-allowed;
  opacity: 0.6;
}

@media (max-width: 720px) {
  .cron-segments {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
