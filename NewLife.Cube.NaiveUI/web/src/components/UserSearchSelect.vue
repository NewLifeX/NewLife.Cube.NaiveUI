<template>
  <n-select
    :value="selectedValue"
    :options="options"
    :loading="loading"
    :placeholder="placeholder || t('search.userHint')"
    :disabled="disabled"
    filterable
    remote
    clearable
    style="width: 100%"
    @search="onSearch"
    @update:value="onChange"
    @focus="ensureLoaded"
    @update:show="onShow"
  />
</template>

<script setup lang="ts">
/**
 * 远程用户模糊选择。
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch?key=` 取前 20 条建议，提交用户编号。
 * 不预加载全量用户，避免用户表过大拖慢页面。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NSelect } from 'naive-ui';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';

/** 用户搜索建议项 */
interface UserOption {
  value: number;
  label: string;
}

const props = withDefaults(
  defineProps<{
    value?: unknown;
    placeholder?: string;
    disabled?: boolean;
  }>(),
  { value: undefined, placeholder: '', disabled: false },
);

const emit = defineEmits<{
  (e: 'update:value', value: number | undefined): void;
}>();

const loading = ref(false);
const options = ref<UserOption[]>([]);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

/** 当前值归一为数字编号 */
const selectedValue = computed<number | null>(() => {
  const value = Number(props.value);
  return Number.isFinite(value) && value > 0 ? value : null;
});

function pickString(row: Record<string, unknown>, names: string[]): string {
  for (const name of names) {
    const value = row[name];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return '';
}

/** 用户行 → 下拉选项；名称优先昵称，附带姓名与代码便于区分同名 */
function toOption(row: Record<string, unknown>): UserOption | null {
  const id = Number(row.id ?? row.Id ?? 0);
  if (!Number.isFinite(id) || id <= 0) return null;
  const name = pickString(row, ['name', 'Name']);
  const displayName = pickString(row, ['displayName', 'DisplayName']);
  const code = pickString(row, ['code', 'Code']);
  const primary = displayName || name || code || `#${id}`;
  const extras = [...new Set([name, code].filter((item) => item && item !== primary))];
  return { value: id, label: extras.length ? `${primary}（${extras.join(' / ')}）` : primary };
}

/** 兼容 `{ data: [...] }` 信封与直接数组两种响应 */
function unwrapRows(body: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(body)) return body as Array<Record<string, unknown>>;
  const data = (body as { data?: unknown } | null | undefined)?.data;
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

async function load(keyword: string): Promise<void> {
  const current = ++seq;
  loading.value = true;
  try {
    const res = await cubeApi.client.get('/Cube/UserSearch', {
      params: { key: keyword || undefined },
    });
    if (current !== seq) return;

    const list = unwrapRows(res?.data)
      .map(toOption)
      .filter((item): item is UserOption => item != null);
    // 搜索结果可能不含当前选中用户，保留原选项避免回显变成编号
    const selected = selectedValue.value;
    if (selected && !list.some((item) => item.value === selected)) {
      list.unshift(options.value.find((item) => item.value === selected) ?? { value: selected, label: `#${selected}` });
    }
    options.value = list;
  } catch {
    if (current === seq) {
      const selected = selectedValue.value;
      options.value = selected ? [{ value: selected, label: `#${selected}` }] : [];
    }
  } finally {
    if (current === seq) loading.value = false;
  }
}

/** 输入防抖，避免每个字符都打后端 */
function onSearch(keyword: string): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void load((keyword ?? '').trim()), 300);
}

function onChange(value: unknown): void {
  const id = Number(value);
  emit('update:value', Number.isFinite(id) && id > 0 ? id : undefined);
}

/** 首屏建议为空时补拉一次（如首次请求失败、打开下拉时重试） */
function ensureLoaded(): void {
  if (!options.value.length && !loading.value) void load('');
}

function onShow(show: boolean): void {
  if (show) ensureLoaded();
}

watch(
  selectedValue,
  (id) => {
    // 外部回填（如 URL userId）但当前选项没有该用户时，补一个编号占位选项
    if (!id || options.value.some((item) => item.value === id)) return;
    options.value = [{ value: id, label: `#${id}` }, ...options.value];
  },
  { immediate: true },
);

onMounted(() => void load(''));

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>
