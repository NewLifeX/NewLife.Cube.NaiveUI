<template>
  <div class="user-search">
    <!-- 失败提示放在选择器上方，避免下拉空菜单遮挡重试按钮 -->
    <div v-if="error && !disabled" class="user-search-error" role="alert">
      <n-text type="error" depth="3" class="user-search-error-text">{{ error }}</n-text>
      <n-button text size="tiny" type="primary" :loading="loading" @click="retry">{{ t('common.retry') }}</n-button>
    </div>
    <n-select
      :value="selectedValue"
      :options="options"
      :loading="loading"
      :placeholder="placeholder || t('search.userHint')"
      :disabled="disabled"
      :status="error ? 'error' : undefined"
      :show="open"
      filterable
      remote
      :clearable="clearable"
      style="width: 100%"
      @search="onSearch"
      @update:value="onChange"
      @focus="ensureLoaded"
      @update:show="onShow"
    >
      <!-- 失败时下拉内容同样显示错误，不能伪装成“暂无数据” -->
      <template #empty>
        <div class="user-search-empty">
          <n-text v-if="error" type="error" depth="3">{{ error }}</n-text>
          <n-text v-else depth="3">{{ t('common.noData') }}</n-text>
        </div>
      </template>
    </n-select>
  </div>
</template>

<script setup lang="ts">
/**
 * 远程用户模糊选择。
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch?key=` 取前 20 条建议，提交用户编号。
 * 不预加载全量用户，避免用户表过大拖慢页面。
 *
 * 请求失败时保留已选用户回显并展示错误与重试，不把失败伪装成“无匹配”；
 * 新输入会立即作废在途请求，避免慢请求返回后覆盖较新的搜索结果。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NButton, NSelect, NText } from 'naive-ui';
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
    /** 是否允许清空；调用方可用它在无法确认关联键可空性时关闭 */
    clearable?: boolean;
  }>(),
  { value: undefined, placeholder: '', disabled: false, clearable: true },
);

const emit = defineEmits<{
  (e: 'update:value', value: number | undefined): void;
}>();

const loading = ref(false);
const error = ref('');
const open = ref(false);
const options = ref<UserOption[]>([]);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
let lastKeyword = '';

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

/** 搜索结果可能不含当前选中用户：保留原选项（或编号占位），避免回显丢失 */
function withSelected(list: UserOption[]): UserOption[] {
  const selected = selectedValue.value;
  if (!selected || list.some((item) => item.value === selected)) return list;
  const known = options.value.find((item) => item.value === selected);
  return [known ?? { value: selected, label: `#${selected}` }, ...list];
}

async function load(keyword: string): Promise<void> {
  lastKeyword = keyword;
  const current = ++seq;
  loading.value = true;
  error.value = '';
  try {
    const res = await cubeApi.client.get('/Cube/UserSearch', {
      params: { key: keyword || undefined },
    });
    if (current !== seq) return;

    const list = unwrapRows(res?.data)
      .map(toOption)
      .filter((item): item is UserOption => item != null);
    options.value = withSelected(list);
  } catch {
    if (current !== seq) return;
    // 明确提示失败并允许重试；只保留已选回显，绝不把失败当成“没有匹配用户”
    error.value = t('search.userLoadFailed');
    options.value = withSelected([]);
    // 关闭下拉，避免空菜单遮挡错误提示与重试按钮
    open.value = false;
  } finally {
    if (current === seq) loading.value = false;
  }
}

/** 输入防抖，避免每个字符都打后端；同时立即作废旧请求，防止慢结果覆盖新输入 */
function onSearch(keyword: string): void {
  if (timer) clearTimeout(timer);
  seq++;
  error.value = '';
  // 新词输入后立即清掉旧建议，防止新结果返回前仍能选中上一次的搜索结果；仅保留已选项用于回显
  options.value = withSelected([]);
  const text = (keyword ?? '').trim();
  timer = setTimeout(() => void load(text), 300);
}

function onChange(value: unknown): void {
  const id = Number(value);
  emit('update:value', Number.isFinite(id) && id > 0 ? id : undefined);
}

/** 重试上一次失败的查询 */
function retry(): void {
  void load(lastKeyword);
}

/** 首屏建议为空时补拉一次（如首次请求失败、打开下拉时重试） */
function ensureLoaded(): void {
  if (!options.value.length && !loading.value && !error.value) void load(lastKeyword);
}

function onShow(show: boolean): void {
  open.value = show;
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
  // 卸载后不再让在途请求更新状态
  seq++;
});
</script>

<style scoped>
.user-search {
  width: 100%;
}

.user-search-error {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.user-search-error-text {
  font-size: var(--fs-small);
}

.user-search-empty {
  padding: 8px 12px;
  text-align: center;
}
</style>
