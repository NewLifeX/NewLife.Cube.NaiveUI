<template>
  <!-- 布尔：全部 / 是 / 否 -->
  <n-select
    v-if="control === 'boolean'"
    :value="booleanValue"
    :options="booleanOptions"
    :placeholder="placeholder"
    style="width: 100%"
    @update:value="(value: string) => set(field.name, value)"
  />

  <!-- 大基数关联（用户）：远程模糊选择，提交用户编号 -->
  <UserSearchSelect
    v-else-if="control === 'user'"
    :value="model[field.name]"
    :placeholder="placeholder"
    @update:value="(value) => set(field.name, value)"
  />

  <!-- 关联字段（mapProvider）：远程模糊检索，提交关联键 -->
  <MapSelect
    v-else-if="control === 'map'"
    :field="field as SearchField"
    :value="model[field.name] as number | string | null | undefined"
    :placeholder="placeholder"
    @update:value="(value) => set(field.name, value)"
  />

  <!-- 枚举 / 数据源 / LOV（单选与多选） -->
  <LovSelect
    v-else-if="['select', 'multi', 'lov', 'lovMulti'].includes(control)"
    :field="field"
    :value="model[field.name]"
    :multiple="control === 'multi' || control === 'lovMulti'"
    :parent-value="parentValue"
    @update:value="(value) => set(field.name, value)"
  />

  <!-- 地区级联 / 时长 / 其它复杂控件复用表单控件 -->
  <FieldInput
    v-else-if="['area', 'timeSpan'].includes(control)"
    :field="field"
    :value="model[field.name]"
    :parent-value="parentValue"
    @update:value="(value) => set(field.name, value)"
  />

  <!-- 单日期/时间 -->
  <n-date-picker
    v-else-if="control === 'date' || control === 'datetime'"
    :value="dateValue"
    :type="control === 'date' ? 'date' : 'datetime'"
    clearable
    style="width: 100%"
    @update:value="(value: number | null) => set(field.name, value ? toDateText(value, control === 'datetime') : '')"
  />

  <!-- 数值 -->
  <n-input-number
    v-else-if="control === 'number'"
    :value="numberValue"
    clearable
    style="width: 100%"
    :placeholder="placeholder"
    @update:value="(value: number | null) => set(field.name, value ?? '')"
  />

  <!-- 文本 -->
  <n-input
    v-else
    :value="textValue"
    :placeholder="placeholder"
    clearable
    @update:value="(value: string) => set(field.name, value)"
    @keydown.enter.prevent="emit('enter')"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NDatePicker, NInput, NInputNumber, NSelect } from 'naive-ui';
import type { DataField } from '@newlifex/cube';
import FieldInput from '@/components/FieldInput.vue';
import LovSelect from '@/components/LovSelect.vue';
import MapSelect from '@/components/MapSelect.vue';
import UserSearchSelect from '@/components/UserSearchSelect.vue';
import { searchControlOf, searchPlaceholder } from '@/utils/search';
import type { SearchField } from '@/utils/mapSearch';
import { t } from '@/utils/i18n';

const props = defineProps<{
  field: DataField;
  /** 搜索表单模型（直接写入） */
  model: Record<string, unknown>;
  parentValue?: unknown;
}>();

const emit = defineEmits<{
  (e: 'enter'): void;
  (e: 'unavailable'): void;
}>();

const control = computed(() => searchControlOf(props.field));
const placeholder = computed(() => searchPlaceholder(props.field));

const booleanOptions = computed(() => [
  { label: t('common.all'), value: '' },
  { label: t('common.yes'), value: 'true' },
  { label: t('common.no'), value: 'false' },
]);

const textValue = computed(() => {
  const value = props.model[props.field.name];
  return value === null || value === undefined ? '' : String(value);
});

/** 布尔值兼容 true/false 与 'true'/'false' */
const booleanValue = computed(() => {
  const value = props.model[props.field.name];
  if (value === true || value === 'true') return 'true';
  if (value === false || value === 'false') return 'false';
  return '';
});

const numberValue = computed<number | null>(() => {
  const value = props.model[props.field.name];
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
});

const dateValue = computed<number | null>(() => {
  const value = props.model[props.field.name];
  if (value === null || value === undefined || value === '') return null;
  const time = new Date(String(value).replace(' ', 'T')).getTime();
  return Number.isFinite(time) ? time : null;
});

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateText(timestamp: number, withTime: boolean): string {
  const date = new Date(timestamp);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

function set(key: string, value: unknown) {
  if (value === '' || value === null || value === undefined) delete props.model[key];
  else props.model[key] = value;
}
</script>
