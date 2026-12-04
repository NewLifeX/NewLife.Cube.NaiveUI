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
      <n-grid :cols="'1 s:2 m:3 l:4'" :x-gap="12" :y-gap="8" responsive="screen">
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
            />
          </n-form-item>
        </n-gi>
        <n-gi v-if="!hasMore" class="search-actions-cell">
          <n-space :size="8" justify="end">
            <n-button type="primary" attr-type="submit" :loading="loading">
              <template #icon>
                <n-icon><SearchOutline /></n-icon>
              </template>
              {{ t('common.search') }}
            </n-button>
            <n-button @click="emit('reset')">{{ t('common.reset') }}</n-button>
          </n-space>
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
              />
            </n-form-item>
          </n-gi>
        </n-grid>
      </template>

      <div class="search-actions">
        <n-space :size="8">
          <n-button type="primary" attr-type="submit" :loading="loading">
            <template #icon>
              <n-icon><SearchOutline /></n-icon>
            </template>
            {{ t('common.search') }}
          </n-button>
          <n-button @click="emit('reset')">{{ t('common.reset') }}</n-button>
          <n-button v-if="hasMore" text size="small" type="primary" @click="toggleMore">
            {{ showMore ? t('list.lessConditions') : t('list.moreConditions') }}
          </n-button>
        </n-space>
        <span v-if="activeCount" class="caption muted">{{ t('list.activeConditions', activeCount) }}</span>
      </div>
    </n-form>
  </n-card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NCard, NButton, NDivider, NForm, NFormItem, NGi, NGrid, NIcon, NSpace, NTag } from 'naive-ui';
import { ChevronDownOutline, ChevronUpOutline, FunnelOutline, SearchOutline } from '@vicons/ionicons5';
import type { DataField } from '@newlifex/cube';
import SearchControl from '@/components/SearchControl.vue';
import RangeControl from '@/components/RangeControl.vue';
import { countActiveSearch, isRangeField } from '@/utils/search';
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

const hasMore = computed(() => props.fields.length > MAX_PRIMARY);
const primaryFields = computed(() => (hasMore.value ? props.fields.slice(0, MAX_PRIMARY) : props.fields));
const moreFields = computed(() => (hasMore.value ? props.fields.slice(MAX_PRIMARY) : []));
const activeCount = computed(() => countActiveSearch(props.fields, props.model));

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

function parentValueOf(field: DataField): unknown {
  if (!field.parentField) return undefined;
  return props.model[field.parentField];
}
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
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}

.search-actions-cell {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
}

.more-divider {
  margin: 10px 0 12px;
  font-size: 12px;
}

@media (max-width: 767px) {
  .search-actions-cell {
    display: none;
  }
}
</style>
