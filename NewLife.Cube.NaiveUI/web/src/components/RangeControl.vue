<template>
  <n-date-picker
    v-if="kind === 'date'"
    :value="dateRange"
    :type="withTime ? 'datetimerange' : 'daterange'"
    clearable
    style="width: 100%"
    @update:value="onDateRange"
  />
  <n-input-group v-else-if="kind === 'number'">
    <n-input-number
      :value="numberValue(field.name)"
      :placeholder="t('common.start')"
      clearable
      style="width: 50%"
      @update:value="(value: number | null) => setValue(field.name, value ?? '')"
    />
    <n-input-number
      :value="numberValue(field.end)"
      :placeholder="t('common.end')"
      clearable
      style="width: 50%"
      @update:value="(value: number | null) => setValue(field.end, value ?? '')"
    />
  </n-input-group>
  <n-input-group v-else>
    <n-input
      :value="textValue(field.name)"
      :placeholder="t('common.start')"
      clearable
      @update:value="(value: string) => setValue(field.name, value)"
      @keydown.enter.prevent="emit('enter')"
    />
    <n-input
      :value="textValue(field.end)"
      :placeholder="t('common.end')"
      clearable
      @update:value="(value: string) => setValue(field.end, value)"
      @keydown.enter.prevent="emit('enter')"
    />
  </n-input-group>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NDatePicker, NInput, NInputGroup, NInputNumber } from 'naive-ui';
import type { DataField } from '@newlifex/cube';
import { t } from '@/utils/i18n';

const props = defineProps<{
  field: DataField & { end: string };
  model: Record<string, unknown>;
}>();

const emit = defineEmits<{
  (e: 'enter'): void;
}>();

const NUMERIC = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float',
]);

const typeName = computed(() => (props.field.typeName ?? '').toLowerCase());
const itemType = computed(() => (props.field.itemType ?? '').toLowerCase());
const withTime = computed(() => typeName.value === 'datetime' || typeName.value === 'datetimeoffset' || itemType.value === 'datetime');

const kind = computed<'date' | 'number' | 'text'>(() => {
  if (typeName.value === 'date' || typeName.value === 'dateonly' || typeName.value === 'datetime' || typeName.value === 'datetimeoffset') return 'date';
  if (itemType.value === 'date' || itemType.value === 'datetime') return 'date';
  if (NUMERIC.has(typeName.value) || ['number', 'money', 'percent', 'percentage', 'gmk'].includes(itemType.value)) return 'number';
  return 'text';
});

function textValue(key: string): string {
  const value = props.model[key];
  return value === null || value === undefined ? '' : String(value);
}

function numberValue(key: string): number | null {
  const value = props.model[key];
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function setValue(key: string, value: unknown) {
  if (value === '') delete props.model[key];
  else props.model[key] = value;
}

function toTimestamp(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const time = new Date(String(value).replace(' ', 'T')).getTime();
  return Number.isFinite(time) ? time : null;
}

const dateRange = computed<[number, number] | null>(() => {
  const start = toTimestamp(props.model[props.field.name]);
  const end = toTimestamp(props.model[props.field.end]);
  if (start === null && end === null) return null;
  return [start ?? Date.now(), end ?? Date.now()];
});

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateText(timestamp: number, time: boolean): string {
  const date = new Date(timestamp);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return time ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

function onDateRange(value: unknown) {
  const pair = Array.isArray(value) ? (value as Array<number | null>) : [];
  if (pair[0]) props.model[props.field.name] = toDateText(pair[0], withTime.value);
  else delete props.model[props.field.name];
  if (pair[1]) props.model[props.field.end] = toDateText(pair[1], withTime.value);
  else delete props.model[props.field.end];
}
</script>
