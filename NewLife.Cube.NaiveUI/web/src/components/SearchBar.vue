<template>
  <n-card v-if="fields.length" class="search-bar" :bordered="true" size="small">
    <div class="search-head">
      <div class="search-title">
        <n-icon class="search-icon"><FunnelOutline /></n-icon>
        <span>{{ t('list.conditions') }}</span>
        <n-tag v-if="activeCount" size="small" :bordered="false" type="success">
          {{ t('list.activeConditions', activeCount) }}
        </n-tag>
      </div>
      <n-button v-if="hasMore" text size="tiny" type="primary" @click="toggleMore">
        {{ showMore ? t('list.lessConditions') : t('list.moreConditions') }}
        <template #icon>
          <n-icon>
            <ChevronUpOutline v-if="showMore" />
            <ChevronDownOutline v-else />
          </n-icon>
        </template>
      </n-button>
    </div>

    <n-form :model="model" label-placement="top" @submit.prevent="emit('search')">
      <n-grid v-if="primaryFields.length" :cols="'1 s:2 m:3 l:4'" :x-gap="12" :y-gap="8" responsive="screen">
        <n-gi v-for="field in primaryFields" :key="field.name">
          <n-form-item :label="field.displayName || field.name" :show-feedback="false">
            <RangeControl
              v-if="isRangeField(field)"
              :field="field"
              :model="model"
              @enter="emit('search')"
            />
            <SearchControl
              v-else
              :field="field"
              :model="model"
              :parent-value="parentValueOf(field)"
              @enter="emit('search')"
              @unavailable="() => markUnavailable(field.name)"
            />
          </n-form-item>
        </n-gi>
      </n-grid>

      <template v-if="hasMore && showMore">
        <n-divider class="more-divider" title-placement="left">{{ t('list.moreConditions') }}</n-divider>
        <n-grid :cols="'1 s:2 m:3 l:4'" :x-gap="12" :y-gap="8" responsive="screen">
          <n-gi v-for="field in moreFields" :key="field.name">
            <n-form-item :label="field.displayName || field.name" :show-feedback="false">
              <RangeControl
                v-if="isRangeField(field)"
                :field="field"
                :model="model"
                @enter="emit('search')"
              />
              <SearchControl
                v-else
                :field="field"
                :model="model"
                :parent-value="parentValueOf(field)"
                @enter="emit('search')"
                @unavailable="() => markUnavailable(field.name)"
              />
            </n-form-item>
          </n-gi>
        </n-grid>
      </template>

      <div class="search-actions">
        <span v-if="activeCount" class="caption muted">{{ t('list.activeConditions', activeCount) }}</span>
        <n-space :size="8" align="center" class="search-action-buttons">
          <!-- 关键字作为最后一个查询项：紧邻搜索按钮、无标签；没有其它条件时也显示 -->
          <n-input
            v-if="keywordField"
            :value="keywordValue"
            :placeholder="keywordPlaceholder"
            clearable
            class="search-keyword"
            @update:value="setKeyword"
            @keydown.enter.prevent="emit('search')"
          />
          <n-button type="primary" attr-type="submit" :loading="loading">
            <template #icon>
              <n-icon><SearchOutline /></n-icon>
            </template>
            {{ t('common.search') }}
          </n-button>
          <n-button @click="emit('reset')">{{ t('common.reset') }}</n-button>
        </n-space>
      </div>
    </n-form>
  </n-card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NCard, NButton, NDivider, NForm, NFormItem, NGi, NGrid, NIcon, NInput, NSpace, NTag } from 'naive-ui';
import { ChevronDownOutline, ChevronUpOutline, FunnelOutline, SearchOutline } from '@vicons/ionicons5';
import type { DataField } from '@newlifex/cube';
import SearchControl from '@/components/SearchControl.vue';
import RangeControl from '@/components/RangeControl.vue';
import { buildSearchParams, countActiveSearch, isRangeField, searchPlaceholder, splitSearchFields, visibleConditionFields } from '@/utils/search';
import { t } from '@/utils/i18n';

const props = defineProps<{
  fields: DataField[];
  loading?: boolean;
  /** 搜索表单模型（双向绑定：控件直接写入该对象） */
  model: Record<string, unknown>;
  /** 折叠状态持久化键（缺省按字段列表哈希） */
  storageKey?: string;
}>();

const emit = defineEmits<{
  (e: 'search'): void;
  (e: 'reset'): void;
}>();

const MAX_PRIMARY = 6;

/** 关键字单独放在动作区，不进入条件栅格 */
const splitFields = computed(() => splitSearchFields(props.fields));
const keywordField = computed(() => splitFields.value.keyword);
/**
 * 条件字段：剔除关键字与「按约定不渲染」的项（无数据源、无映射的纯数值列），
 * 以及候选地址全部不可用的关联字段（由 MapSelect 在请求失败后上报）。
 * 否则会留下一个只有标签没有控件的空列。
 */
const conditionFields = computed(() => visibleConditionFields(props.fields, unavailableMap.value));

/** 已确认候选地址不可用的关联字段（小写字段名） */
const unavailableMap = ref<Set<string>>(new Set());

/** 关联字段候选地址不可用：隐藏该搜索项（SPA-20r 降级） */
function markUnavailable(name: string) {
  if (unavailableMap.value.has(name.toLowerCase())) return;
  unavailableMap.value = new Set([...unavailableMap.value, name.toLowerCase()]);
}

const hasMore = computed(() => conditionFields.value.length > MAX_PRIMARY);
const primaryFields = computed(() =>
  hasMore.value ? conditionFields.value.slice(0, MAX_PRIMARY) : conditionFields.value,
);
const moreFields = computed(() => (hasMore.value ? conditionFields.value.slice(MAX_PRIMARY) : []));
const activeCount = computed(() => {
  // 只统计实际渲染出来的条件（按约定不渲染的数值列不计入）
  const rendered = new Set(conditionFields.value.map((field) => field.name));
  return countActiveSearch(
    props.fields.filter((field) => rendered.has(field.name) || field.kind === 'keyword' || field.name.toLowerCase() === 'q'),
    props.model,
  );
});

const keywordValue = computed(() => {
  const value = keywordField.value ? props.model[keywordField.value.name] : undefined;
  return value === null || value === undefined ? '' : String(value);
});
const keywordPlaceholder = computed(() =>
  keywordField.value ? searchPlaceholder(keywordField.value) : t('list.keywordPlaceholder'),
);

const storageKey = computed(
  () => `cube.naive.search.${props.storageKey ?? props.fields.map((field) => field.name).join(',')}`,
);

const showMore = ref(false);

function loadShowMore() {
  try {
    showMore.value = localStorage.getItem(storageKey.value) === '1';
  } catch {
    showMore.value = false;
  }
}

function toggleMore() {
  showMore.value = !showMore.value;
  try {
    localStorage.setItem(storageKey.value, showMore.value ? '1' : '0');
  } catch {
    /* 忽略 */
  }
}

watch(storageKey, loadShowMore, { immediate: true });

function setKeyword(value: string) {
  if (!keywordField.value) return;
  if (value === '') delete props.model[keywordField.value.name];
  else props.model[keywordField.value.name] = value;
}

function parentValueOf(field: DataField): unknown {
  if (!field.parentField) return undefined;
  return props.model[field.parentField];
}

/**
 * 搜索查询参数：剔除按约定不渲染的搜索项残留值。
 *
 * 纯数值列与无来源的关联列不渲染控件，若 searchForm 里还留着旧值（例如从别的页面带过来），
 * 不能把它当成有效查询条件提交。
 *
 * @returns 查询参数
 */
function searchQuery(): Record<string, unknown> {
  const params = buildSearchParams(props.fields, props.model);
  const rendered = new Set(conditionFields.value.map((field) => field.name.toLowerCase()));
  for (const field of splitFields.value.conditions) {
    // 未渲染的条件（约定不显示 / 候选地址不可用）不参与查询，避免提交看不见的条件
    if (!rendered.has(field.name.toLowerCase())) delete params[field.name];
  }
  return params;
}

defineExpose({ searchQuery });
</script>

<style scoped>
.search-bar {
  margin-bottom: 16px;
}

.search-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.search-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--text-1);
}

.search-icon {
  color: var(--brand);
}

.search-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
  flex-wrap: wrap;
}

.search-actions > .caption {
  margin-right: auto;
}

.search-action-buttons {
  margin-left: auto;
}

.search-keyword {
  width: 220px;
}

.more-divider {
  margin: 10px 0 12px;
  font-size: 12px;
}

@media (max-width: 767px) {
  .search-action-buttons {
    width: 100%;
  }

  .search-keyword {
    width: 100%;
  }
}
</style>
