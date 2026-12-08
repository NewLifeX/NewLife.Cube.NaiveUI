<template>
  <div class="map-select">
    <!-- 请求失败必须显式提示并允许重试，不能伪装成「暂无数据」 -->
    <div v-if="error" class="map-select-error" role="alert">
      <n-text type="error" depth="3" class="map-select-error-text">{{ error }}</n-text>
      <n-button text size="tiny" type="primary" :loading="loading" @click="retry">{{ t('common.retry') }}</n-button>
    </div>
    <n-select
      :value="modelValue"
      :options="options"
      :loading="loading"
      :disabled="disabled"
      :clearable="clearable"
      filterable
      remote
      :placeholder="placeholder || t('search.mapHint', label)"
      :status="error ? 'error' : undefined"
      style="width: 100%"
      @search="onSearch"
      @update:value="onChange"
    >
      <template #empty>
        <div class="map-select-empty">
          <n-text v-if="error" type="error" depth="3">{{ error }}</n-text>
          <n-text v-else depth="3">{{ t('common.noData') }}</n-text>
        </div>
      </template>
    </n-select>
  </div>
</template>

<script setup lang="ts">
/**
 * 关联字段远程模糊选择（SPA-20r）。
 *
 * 关联表很大（用户、海量租户）时后端不下发 `dataSource`，只给 `mapProvider`，
 * 这时按关键字远程检索取前 20 条，提交关联键而不是显示名：
 * - 用户实体走 `/Cube/UserSearch?key=`，按用户名/昵称/手机号模糊匹配；
 * - 其它实体走 `/api/{entity}?q=`，显示字段取 `mapProvider.display`。
 *
 * 请求失败时保留已选回显并展示错误与重试，不把失败伪装成「无匹配」；
 * 新输入立即作废在途请求，避免慢请求返回后覆盖较新的结果。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NButton, NSelect, NText } from 'naive-ui';
import cubeApi from '@/api';
import { t } from '@/utils/i18n';
import { buildMapRemoteRequest, resolveMapSearchPlan, toMapOption, toMapSubmitValue, type SearchField } from '@/utils/mapSearch';

const props = withDefaults(
  defineProps<{
    value?: number | string | null;
    /** 搜索字段元数据（含 mapProvider / mapField） */
    field: SearchField;
    placeholder?: string;
    disabled?: boolean;
    clearable?: boolean;
  }>(),
  { value: undefined, placeholder: '', disabled: false, clearable: true },
);

const emit = defineEmits<{
  (e: 'update:value', value: number | string | undefined): void;
}>();

interface Option {
  value: number | string;
  label: string;
}

const plan = computed(() => resolveMapSearchPlan(props.field));
const label = computed(() => props.field.displayName || props.field.name);
const modelValue = computed<number | string | null>(() => props.value ?? null);

const options = ref<Option[]>([]);
const loading = ref(false);
const error = ref('');
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

async function load(keyword: string): Promise<void> {
  const request = buildMapRemoteRequest(plan.value, keyword);
  if (!request) return;
  const provider = plan.value.kind === 'remote' ? plan.value.provider : { entity: '', key: 'Id', display: 'Name' };

  const current = ++seq;
  loading.value = true;
  try {
    const res = (await cubeApi.client.get(request.url, { params: request.params })) as
      | { data?: Record<string, unknown>[] }
      | Record<string, unknown>[]
      | undefined;

    if (current !== seq) return;
    // 兼容 `{ data: [...] }` 信封与直接数组两种响应
    const rows = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
    const list = rows.map((row) => toMapOption(row, provider)).filter((item): item is Option => item != null);

    // 当前选中项不在结果里时保留，避免回显成编号
    const selected = options.value.find((item) => String(item.value) === String(props.value));
    if (selected && !list.some((item) => String(item.value) === String(selected.value))) list.unshift(selected);
    options.value = list;
    error.value = '';
  } catch {
    if (current !== seq) return;
    // 明确提示失败并允许重试；只保留已选回显，绝不把失败当成「没有匹配」
    error.value = t('search.userLoadFailed');
    options.value =
      props.value === undefined || props.value === null || props.value === ''
        ? []
        : [{ value: props.value, label: `#${props.value}` }];
  } finally {
    if (current === seq) loading.value = false;
  }
}

/** 输入防抖，避免每个字符都打后端；同时立即作废旧请求 */
function onSearch(keyword: string): void {
  if (timer) clearTimeout(timer);
  seq++;
  timer = setTimeout(() => void load((keyword ?? '').trim()), 300);
}

function onChange(value: unknown): void {
  emit('update:value', toMapSubmitValue(value));
}

function retry(): void {
  void load('');
}

onMounted(() => void load(''));

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
  seq++;
});

// 外部换了实体（同一组件复用于不同字段）时重新拉取候选
watch(
  () => props.field.mapProvider?.entity,
  () => {
    options.value = [];
    void load('');
  },
);
</script>

<style scoped>
.map-select {
  width: 100%;
}

.map-select-error {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.map-select-error-text {
  font-size: var(--fs-small);
}

.map-select-empty {
  padding: 8px 12px;
  text-align: center;
}
</style>
