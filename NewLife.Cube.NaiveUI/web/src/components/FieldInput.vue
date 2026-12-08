<template>
  <!-- 地区级联（ItemType=area/area1~4）：按层级渲染多级下拉，提交最后一级编号 -->
  <div v-if="widget === 'area'" class="field-area">
    <n-select
      v-for="(levelOptions, level) in areaOptions"
      :key="level"
      :value="areaPath[level] ?? null"
      :options="levelOptions.map((o) => ({ label: o.name, value: o.id }))"
      :disabled="disabled"
      :placeholder="level === 0 ? t('search.select', t('field.province')) : t('search.select', t('field.subRegion'))"
      clearable
      style="width: 100%; margin-bottom: 4px"
      @update:value="(v: any) => onAreaChange(level, v)"
    />
  </div>

  <!-- 时长（ItemType=TimeSpan）：时:分:秒，对外仍是原始存储值 -->
  <div v-else-if="widget === 'timeSpan'" class="field-timespan">
    <n-input-number
      v-for="(part, index) in spanPartsList"
      :key="index"
      :value="part.value ?? null"
      :min="0"
      :max="part.max"
      :precision="part.precision"
      :disabled="disabled"
      :placeholder="part.placeholder"
      style="width: 88px"
      @update:value="(v: any) => onSpanChange(index, v)"
    />
  </div>

  <!-- 大基数用户关联（ItemType=user，含 Map 虚拟关联）：远程模糊选择，提交用户编号 -->
  <div v-else-if="isUserWidget" class="field-user">    <UserSearchSelect
      :value="value"
      :disabled="userDisabled"
      :placeholder="t('search.userHint')"
      @update:value="onUserValue"
    />
    <n-text v-if="clearNotice" type="error" depth="3" class="field-clear-notice">{{ clearNotice }}</n-text>
  </div>

  <!-- Cron 表达式（ItemType=cron）：六段输入 + 常用模板 + 人话预览 -->
  <CronEditor
    v-else-if="isCronWidget"
    :value="(value as string) ?? ''"
    :disabled="disabled"
    @update:value="(v: string) => emit('update:value', v)"
  />

  <n-switch
    v-else-if="widget === 'switch'"
    :value="!!value"
    :disabled="disabled"
    @update:value="(v: any) => emit('update:value', !!v)"
  />

  <LovSelect
    v-else-if="isLovWidget"
    :field="field"
    :value="value"
    :disabled="disabled"
    :parent-value="parentValue"
    @update:value="(v) => emit('update:value', v)"
  />

  <n-input-number
    v-else-if="widget === 'number' || widget === 'mapInput'"
    :value="toNumber(value)"
    :precision="precisionOf"
    :disabled="disabled"
    :placeholder="t('search.enter', label)"
    style="width: 100%"
    @update:value="(v: any) => emit('update:value', v ?? '')"
  />

  <n-date-picker
    v-else-if="widget === 'datetime'"
    :value="toTimestamp(value)"
    type="datetime"
    :disabled="disabled"
    :placeholder="t('search.select', label)"
    clearable
    style="width: 100%"
    @update:value="(v: any) => emit('update:value', formatDateTime(v, true))"
  />

  <n-date-picker
    v-else-if="widget === 'date'"
    :value="toTimestamp(value)"
    type="date"
    :disabled="disabled"
    :placeholder="t('search.select', label)"
    clearable
    style="width: 100%"
    @update:value="(v: any) => emit('update:value', formatDateTime(v, false))"
  />

  <n-time-picker
    v-else-if="widget === 'time'"
    :value="(value as string) ?? ''"
    value-format="HH:mm:ss"
    :disabled="disabled"
    :placeholder="t('search.select', label)"
    clearable
    style="width: 100%"
    @update:value="(v: any) => emit('update:value', v ?? '')"
  />

  <RichTextField
    v-else-if="widget === 'html' || widget === 'markdown'"
    :value="value"
    :label="label"
    :mode="widget === 'markdown' ? 'markdown' : 'html'"
    :disabled="disabled"
    @update:value="(v) => emit('update:value', v)"
  />

  <JsonField v-else-if="widget === 'json'" :value="value" :disabled="disabled" @update:value="(v) => emit('update:value', v)" />

  <n-input
    v-else-if="widget === 'textarea' || widget === 'code'"
    :value="value ?? ''"
    type="textarea"
    :disabled="disabled"
    :placeholder="t('search.enter', label)"
    :autosize="{ minRows: 3, maxRows: 10 }"
    @update:value="(v: string) => emit('update:value', v)"
  />

  <n-input
    v-else-if="widget === 'password'"
    :value="value ?? ''"
    type="password"
    show-password-on="click"
    :disabled="disabled"
    :placeholder="t('search.enter', label)"
    @update:value="(v: string) => emit('update:value', v)"
  />

  <div v-else-if="widget === 'color'" class="field-color">
    <n-color-picker
      :value="String(value ?? '#18a058')"
      :disabled="disabled"
      :show-alpha="false"
      @update:value="(v: string) => emit('update:value', v)"
    />
    <n-input
      :value="value ?? ''"
      :disabled="disabled"
      :placeholder="t('field.colorPlaceholder')"
      clearable
      @update:value="(v: string) => emit('update:value', v)"
    />
  </div>

  <IconSelect
    v-else-if="widget === 'icon'"
    :value="String(value ?? '')"
    :disabled="disabled"
    @update:value="(v) => emit('update:value', v)"
  />

  <!-- 图片 / 附件：支持上传与地址手填 -->
  <UploadField
    v-else-if="widget === 'image' || widget === 'file'"
    :field="field"
    :value="value"
    :disabled="disabled"
    :upload-type="uploadType"
    :record-id="recordId"
    @update:value="(v) => emit('update:value', v)"
  />

  <a v-else-if="widget === 'link' && field.url" :href="field.url" :target="field.target || '_self'">
    {{ field.text || value || field.url }}
  </a>

  <span v-else-if="widget === 'readonly'" class="field-readonly">{{ value ?? '-' }}</span>

  <n-input
    v-else
    :value="value ?? ''"
    :disabled="disabled"
    :type="inputType"
    :maxlength="field.length && field.length > 0 ? field.length : undefined"
    :placeholder="t('search.enter', label)"
    clearable
    @update:value="(v: string) => emit('update:value', v)"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { AreaOption, DataField, TimeSpanParts, TimeSpanUnit } from '@newlifex/cube';
import {
  createAreaCascade,
  isNumericMapKey,
  joinTimeSpan,
  resolveWidget,
  splitTimeSpan,
  timeSpanUnitOfDescription,
} from '@newlifex/cube';
import { t } from '@/utils/i18n';
import cubeApi from '@/api';
import { isUserField } from '@/utils/search';
import CronEditor from '@/components/CronEditor.vue';
import IconSelect from '@/components/IconSelect.vue';
import JsonField from '@/components/JsonField.vue';
import LovSelect from '@/components/LovSelect.vue';
import RichTextField from '@/components/RichTextField.vue';
import UploadField from '@/components/UploadField.vue';
import UserSearchSelect from '@/components/UserSearchSelect.vue';

const props = defineProps<{
  field: DataField;
  value?: any;
  disabled?: boolean;
  /** 实体路径（上传接口使用） */
  uploadType?: string;
  /** 主记录主键（编辑时关联附件） */
  recordId?: number | string;
  /** 级联父字段当前值（枚举子字典过滤） */
  parentValue?: unknown;
}>();

const emit = defineEmits<{
  (e: 'update:value', v: any): void;
}>();

const mapping = computed(() => resolveWidget(props.field));
const widget = computed(() => mapping.value.widget);
const label = computed(() => props.field.displayName || props.field.name);

const isLovWidget = computed(() => ['select', 'lov', 'lovMulti', 'mapSelect'].includes(widget.value));

/** 大基数用户字段（itemType=user）。Map 虚拟关联同样按关联键读写，提交用户编号 */
const isUserWidget = computed(() => isUserField(props.field));

/** Cron 字段（itemType=cron）：后端标记后不得退化成纯文本框 */
const isCronWidget = computed(() => (props.field.itemType ?? '').trim().toLowerCase() === 'cron');

/**
 * Map 虚拟字段的 readOnly 描述的是展示名本身，后端 IsEditableFormField 对数值关联键仍允许编辑，
 * 因此不能把 disabled 直接透传给映射用户控件；非数值/未知键类型保持只读。
 */
const isMappedNumericUser = computed(() => isUserWidget.value && !!props.field.mapField && isNumericMapKey(props.field));
const userDisabled = computed(() => props.disabled === true && !isMappedNumericUser.value);

/** 清空被拒绝时的显式提示；有值时提交仍使用原关联编号 */
const clearNotice = ref('');

/**
 * 用户关联值变更。
 *
 * 后端 PUT 为部分更新：省略键会保留旧值，显式 null 才清空。
 * - 普通字段：非 virtual 且 nullable=true 时可安全提交 null；
 * - 配置页字段（virtual=true）：ConfigController 的 nullable 不可信且整对象绑定，拒绝清空；
 * - 普通非空键：不能猜 0，拒绝清空并提示；
 * - Map 虚拟字段：/meta 的 nullable/typeName 属于展示名，关联键可空性未下发，拒绝清空并提示。
 */
function onUserValue(v: unknown): void {
  if (v !== undefined && v !== null) {
    clearNotice.value = '';
    emit('update:value', v);
    return;
  }
  // 配置页 ConfigController 会把所有字段 nullable 置 true，且 ObjectController 整对象绑定，不能据此清空
  if (props.field.virtual === true) {
    clearNotice.value = t('search.userClearObjectBinding');
    return;
  }
  if (isMappedNumericUser.value) {
    clearNotice.value = t('search.userClearUnavailable');
    return;
  }
  if (props.field.nullable === true) {
    clearNotice.value = '';
    emit('update:value', null);
    return;
  }
  clearNotice.value = t('search.userClearNotNullable');
}

/** 输入框原生类型：邮箱/电话/网址用浏览器校验，其余文本 */
const inputType = computed(() => {
  switch (widget.value) {
    case 'email':
      return 'text';
    case 'phone':
      return 'tel';
    case 'url':
      return 'url';
    default:
      return 'text';
  }
});

/** 数值精度：Decimal 使用 scale，整数固定 0，浮点不限制 */
const precisionOf = computed(() => {
  const type = (props.field.typeName ?? '').toLowerCase();
  if (type === 'decimal') return Number(props.field.scale ?? 0);
  if (type === 'double' || type === 'single' || type === 'float') return undefined;
  return 0;
});

function toNumber(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** 字符串 → 时间戳（仅用于日期控件显示） */
function toTimestamp(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const text = String(v).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (match) {
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4] ?? 0),
      Number(match[5] ?? 0),
      Number(match[6] ?? 0),
    ).getTime();
  }
  const time = new Date(text).getTime();
  return Number.isNaN(time) ? null : time;
}

/** 时间戳 → 后端可解析的本地时间字符串 */
function formatDateTime(v: unknown, withTime: boolean): string {
  if (v === null || v === undefined || v === '') return '';
  const date = new Date(Number(v));
  if (Number.isNaN(date.getTime())) return '';
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

// ── 时长 ──
const spanUnit = computed<TimeSpanUnit>(
  () => (mapping.value.props?.unit as TimeSpanUnit) ?? timeSpanUnitOfDescription(props.field.description),
);
const spanParts = ref<TimeSpanParts>(splitTimeSpan(props.value, spanUnit.value));
/** 原始值为空时保持三格空置，避免“看起来已填 0 实际未提交” */
const spanBlank = ref(props.value === null || props.value === undefined || props.value === '');
watch(
  () => props.value,
  (v) => {
    spanBlank.value = v === null || v === undefined || v === '';
    spanParts.value = splitTimeSpan(v, spanUnit.value);
  },
);

const spanPartsList = computed(() => [
  { value: spanBlank.value ? undefined : spanParts.value.hours, max: undefined, precision: 0, placeholder: t('field.hours') },
  { value: spanBlank.value ? undefined : spanParts.value.minutes, max: 59, precision: 0, placeholder: t('field.minutes') },
  {
    value: spanBlank.value ? undefined : spanParts.value.seconds,
    max: 59,
    precision: spanUnit.value === 'milliseconds' ? 3 : 0,
    placeholder: t('field.seconds'),
  },
]);

const SPAN_KEYS: (keyof TimeSpanParts)[] = ['hours', 'minutes', 'seconds'];

function onSpanChange(index: number, v: any) {
  const next = { ...spanParts.value, [SPAN_KEYS[index]]: Number(v ?? 0) || 0 };
  spanParts.value = next;
  spanBlank.value = false;
  emit('update:value', joinTimeSpan(next, spanUnit.value));
}

// ── 地区级联 ──
const areaOptions = ref<AreaOption[][]>([]);
const areaPath = ref<number[]>([]);
let areaCascade: ReturnType<typeof createAreaCascade> | null = null;

function applyArea(state: { options: AreaOption[][]; path: number[] }) {
  areaOptions.value = state.options;
  areaPath.value = state.path;
}

async function initArea(value: any) {
  areaCascade ??= createAreaCascade(cubeApi.area, Number(mapping.value.props?.areaLevel ?? 3) || 3);
  applyArea(await areaCascade.init(toNumber(value) ?? 0));
}

async function onAreaChange(level: number, v: any) {
  if (!areaCascade) return;
  const state = await areaCascade.selectLevel(level, v === '' || v == null ? null : Number(v));
  applyArea(state);
  emit('update:value', state.value ?? '');
}

onMounted(() => {
  if (widget.value === 'area') void initArea(props.value);
});

watch(
  () => props.value,
  (v) => {
    if (widget.value !== 'area' || !areaCascade) return;
    const current = areaCascade.snapshot.value;
    if (Number(v ?? 0) !== Number(current ?? 0)) void initArea(v);
  },
);
</script>

<style scoped>
.field-timespan {
  display: flex;
  gap: 6px;
}

.field-color {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.field-color :deep(.n-color-picker) {
  width: 120px;
  flex-shrink: 0;
}

.field-readonly {
  color: var(--n-text-color-3);
}

.field-area {
  width: 100%;
}

.field-user {
  width: 100%;
}

.field-clear-notice {
  display: block;
  margin-top: 2px;
  font-size: var(--fs-small);
}
</style>
