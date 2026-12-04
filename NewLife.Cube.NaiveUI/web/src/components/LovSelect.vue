<template>
  <n-select
    :value="selectValue"
    :options="selectOptions"
    :multiple="multiple"
    :disabled="disabled"
    :loading="loading"
    :placeholder="placeholder"
    clearable
    filterable
    style="width: 100%"
    @update:value="onChange"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { DataField } from '@newlifex/cube';
import { resolveWidget } from '@newlifex/cube';
import cubeApi from '@/api';
import { createLovLoader, optionsFromDataSource, type LovOption } from '@/utils/lov';
import { t } from '@/utils/i18n';

const props = defineProps<{
  field: DataField;
  value?: unknown;
  disabled?: boolean;
  /** 显式多选覆盖（搜索区按元数据 multiple 判定，避免名称后缀误判） */
  multiple?: boolean;
  /** 级联父字段的当前值（枚举子字典过滤） */
  parentValue?: unknown;
}>();

const emit = defineEmits<{
  (e: 'update:value', v: unknown): void;
}>();

const loader = createLovLoader(cubeApi.client);
const options = ref<LovOption[]>([]);
const loading = ref(false);

const multiple = computed(() => {
  if (props.multiple !== undefined) return props.multiple;
  const widget = resolveWidget(props.field).widget;
  return widget === 'lovMulti' || !!props.field.multiple;
});
const label = computed(() => props.field.displayName || props.field.name);
const placeholder = computed(() => t('search.select', label.value));

const filteredOptions = computed(() => {
  const parent = props.parentValue;
  if (parent === undefined || parent === null || parent === '') return options.value;
  const key = String(parent);
  const hasParent = options.value.some((item) => item.parent !== undefined && item.parent !== null);
  if (!hasParent) return options.value;
  return options.value.filter((item) => item.parent === null || item.parent === undefined || item.parent === key);
});

const selectOptions = computed(() => filteredOptions.value.map((option) => ({ label: option.label, value: option.value })));

function toArray(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.map(String);
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* 按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

const selectValue = computed(() => (multiple.value ? toArray(props.value) : props.value == null || props.value === '' ? null : String(props.value)));

function onChange(value: unknown) {
  if (multiple.value) {
    const array = Array.isArray(value) ? value.map(String) : toArray(value);
    emit('update:value', array.join(','));
    return;
  }
  emit('update:value', value == null ? '' : String(value));
}

async function load() {
  const local = optionsFromDataSource(props.field.dataSource);
  if (local.length) {
    options.value = local;
    return;
  }
  loading.value = true;
  try {
    options.value = await loader.load(props.field);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(
  () => props.field.lovCode,
  () => {
    options.value = [];
    void load();
  },
);
</script>
