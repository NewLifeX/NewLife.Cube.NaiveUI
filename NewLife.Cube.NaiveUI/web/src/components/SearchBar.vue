<template>
  <n-card v-if="fields.length" class="search-bar" :bordered="true" size="small">
    <n-form :model="model" label-placement="left" label-width="auto" @submit.prevent="emit('search')">
      <n-grid :cols="'1 s:2 m:3'" :x-gap="12" :y-gap="8" responsive="screen">
        <n-gi v-for="field in fields" :key="field.name">
          <n-form-item :label="field.displayName || field.name" :show-feedback="false">
            <!-- 关键字 -->
            <n-input
              v-if="isKeywordField(field)"
              :value="textValue(field.name)"
              placeholder="请输入关键字"
              clearable
              class="search-keyword"
              @update:value="(v: string) => setValue(field.name, v)"
              @keydown.enter.prevent="emit('search')"
            />

            <!-- 日期区间 -->
            <n-date-picker
              v-else-if="isRangeField(field) && isDateField(field)"
              :value="dateRangeValue(field)"
              type="daterange"
              clearable
              style="width: 100%"
              @update:value="(v: any) => setDateRange(field, v)"
            />

            <!-- 数值/文本区间 -->
            <n-input-group v-else-if="isRangeField(field)">
              <n-input
                :value="textValue(field.name)"
                placeholder="开始"
                @update:value="(v: string) => setValue(field.name, v)"
              />
              <n-input
                :value="textValue(field.end)"
                placeholder="结束"
                @update:value="(v: string) => setValue(field.end, v)"
              />
            </n-input-group>

            <!-- 枚举 / 布尔 -->
            <n-select
              v-else-if="hasOptions(field)"
              :value="selectValue(field)"
              :options="optionsOf(field)"
              :placeholder="searchPlaceholder(field)"
              clearable
              style="width: 100%"
              @update:value="(v: any) => setValue(field.name, v)"
            />

            <!-- 其它文本 -->
            <n-input
              v-else
              :value="textValue(field.name)"
              :placeholder="searchPlaceholder(field)"
              clearable
              @update:value="(v: string) => setValue(field.name, v)"
              @keydown.enter.prevent="emit('search')"
            />
          </n-form-item>
        </n-gi>
        <n-gi>
          <n-space :size="8">
            <n-button type="primary" :loading="loading" @click="emit('search')">
              <template #icon>
                <n-icon><SearchOutline /></n-icon>
              </template>
              搜索
            </n-button>
            <n-button @click="emit('reset')">重置</n-button>
          </n-space>
        </n-gi>
      </n-grid>
    </n-form>
  </n-card>
</template>

<script setup lang="ts">
import type { DataField } from '@newlifex/cube';
import { SearchOutline } from '@vicons/ionicons5';
import { isKeywordField, isRangeField, searchPlaceholder } from '@/utils/search';

const props = defineProps<{
  fields: DataField[];
  loading?: boolean;
  /** 搜索表单模型（双向绑定：控件直接写入该对象） */
  model: Record<string, unknown>;
}>();

const emit = defineEmits<{
  (e: 'search'): void;
  (e: 'reset'): void;
}>();

function textValue(key: string): string {
  const value = props.model[key];
  return value === null || value === undefined ? '' : String(value);
}

function setValue(key: string, value: unknown) {
  props.model[key] = value;
}

function isDateField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'datetime' || type === 'date' || type === 'datetimeoffset';
}

function hasOptions(field: DataField): boolean {
  return (field.dataSource && Object.keys(field.dataSource).length > 0) || field.typeName === 'Boolean';
}

function optionsOf(field: DataField): Array<{ value: string | boolean; label: string }> {
  if (field.typeName === 'Boolean' && (!field.dataSource || !Object.keys(field.dataSource).length)) {
    return [
      { value: true, label: '是' },
      { value: false, label: '否' },
    ];
  }
  return Object.entries(field.dataSource ?? {}).map(([value, label]) => ({ value, label: String(label) }));
}

function selectValue(field: DataField): string | boolean | null {
  const value = props.model[field.name];
  return value === null || value === undefined || value === '' ? null : (value as string | boolean);
}

function toTimestamp(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const time = new Date(String(value)).getTime();
  return Number.isNaN(time) ? null : time;
}

function dateRangeValue(field: DataField & { end: string }): [number, number] | null {
  const start = toTimestamp(props.model[field.name]);
  const end = toTimestamp(props.model[field.end]);
  if (start === null && end === null) return null;
  return [start ?? Date.now(), end ?? Date.now()];
}

function toDateText(timestamp: unknown, withTime: boolean): string {
  if (timestamp === null || timestamp === undefined) return '';
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

function setDateRange(field: DataField & { end: string }, value: unknown) {
  const pair = Array.isArray(value) ? value : [];
  const withTime = isDateField(field) && (field.typeName ?? '').toLowerCase() !== 'date';
  props.model[field.name] = pair[0] ? toDateText(pair[0], withTime) : '';
  props.model[field.end] = pair[1] ? toDateText(pair[1], withTime) : '';
}
</script>

<style scoped>
.search-bar {
  margin-bottom: 16px;
}
.search-keyword {
  min-width: 160px;
}
</style>
