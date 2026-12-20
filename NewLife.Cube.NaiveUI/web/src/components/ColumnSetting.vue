<template>
  <n-popover trigger="click" placement="bottom-start" @update:show="onVisibleChange">
    <template #trigger>
      <n-button>
        <template #icon>
          <n-icon><SettingsOutline /></n-icon>
        </template>
        {{ t('list.columns') }}
      </n-button>
    </template>
    <div class="column-setting">
      <div class="column-header">
        <span>{{ t('list.columnsTitle') }}</span>
        <n-button text type="primary" size="tiny" @click="reset">{{ t('list.restoreDefault') }}</n-button>
      </div>
      <div class="column-list">
        <div v-for="(item, index) in orderedFields" :key="item.name" class="column-row">
          <n-checkbox :checked="!hidden.has(item.name.toLowerCase())" @update:checked="(v: boolean) => toggle(item.name, v)">
            {{ item.header || item.displayName || item.name }}
          </n-checkbox>
          <n-space :size="2" align="center">
            <n-button
              size="tiny"
              :type="pinSide(item.name) === 'left' ? 'primary' : 'default'"
              :secondary="pinSide(item.name) !== 'left'"
              :title="t('list.fixedLeft')"
              :aria-label="`${t('list.fixedLeft')} ${item.header || item.displayName || item.name}`"
              :aria-pressed="pinSide(item.name) === 'left'"
              @click="toggleFixed(item.name, 'left')"
            >
              <template #icon>
                <n-icon><ChevronBackOutline /></n-icon>
              </template>
            </n-button>
            <n-button
              size="tiny"
              :type="pinSide(item.name) === 'right' ? 'primary' : 'default'"
              :secondary="pinSide(item.name) !== 'right'"
              :title="t('list.fixedRight')"
              :aria-label="`${t('list.fixedRight')} ${item.header || item.displayName || item.name}`"
              :aria-pressed="pinSide(item.name) === 'right'"
              @click="toggleFixed(item.name, 'right')"
            >
              <template #icon>
                <n-icon><ChevronForwardOutline /></n-icon>
              </template>
            </n-button>
            <n-button size="tiny" quaternary :disabled="index === 0" @click="move(index, -1)">
              <template #icon>
                <n-icon><ChevronUpOutline /></n-icon>
              </template>
            </n-button>
            <n-button size="tiny" quaternary :disabled="index === orderedFields.length - 1" @click="move(index, 1)">
              <template #icon>
                <n-icon><ChevronDownOutline /></n-icon>
              </template>
            </n-button>
          </n-space>
        </div>
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { DataField } from '@newlifex/cube';
import { ChevronBackOutline, ChevronDownOutline, ChevronForwardOutline, ChevronUpOutline, SettingsOutline } from '@vicons/ionicons5';
import type { ColumnPrefs } from '@/utils/prefs';
import { t } from '@/utils/i18n';

const props = defineProps<{
  fields: DataField[];
}>();

const prefs = defineModel<ColumnPrefs>({ required: true });

const emit = defineEmits<{
  (e: 'change', prefs: ColumnPrefs): void;
}>();

const names = ref<string[]>([]);
const hidden = ref<Set<string>>(new Set());
const fixed = ref<Record<string, 'left' | 'right'>>({});

function syncFromPrefs() {
  const order = prefs.value.order?.length ? prefs.value.order : props.fields.map((field) => field.name);
  const byName = new Map(props.fields.map((field) => [field.name.toLowerCase(), field]));
  const ordered: string[] = [];
  for (const name of order) {
    const field = byName.get(name.toLowerCase());
    if (field && !ordered.includes(field.name)) ordered.push(field.name);
  }
  for (const field of props.fields) {
    if (!ordered.includes(field.name)) ordered.push(field.name);
  }
  names.value = ordered;

  const nextHidden = new Set((prefs.value.hidden ?? []).map((name) => name.toLowerCase()));
  for (const field of props.fields) {
    // 元数据默认不可见的列保持隐藏，除非用户显式打开
    if (field.visible === false && !(prefs.value.order ?? []).length) nextHidden.add(field.name.toLowerCase());
  }
  hidden.value = nextHidden;

  const nextFixed: Record<string, 'left' | 'right'> = {};
  const savedOrder = (prefs.value.order ?? []).length > 0;
  if (!savedOrder) {
    for (const field of props.fields) {
      if (field.fixed === 'left' || field.fixed === 'right') nextFixed[field.name.toLowerCase()] = field.fixed;
    }
  }
  for (const name of prefs.value.fixed ?? []) nextFixed[name.toLowerCase()] = 'left';
  for (const name of prefs.value.fixedRight ?? []) nextFixed[name.toLowerCase()] = 'right';
  fixed.value = nextFixed;
}

watch(() => props.fields, syncFromPrefs, { immediate: true, deep: false });
watch(prefs, syncFromPrefs, { deep: true });

const orderedFields = computed(() => {
  const byName = new Map(props.fields.map((field) => [field.name, field]));
  return names.value.map((name) => byName.get(name)).filter((field): field is DataField => !!field);
});

function publish() {
  const orders = orderedFields.value.map((field) => field.name);
  const hiddenNames = orderedFields.value.filter((field) => hidden.value.has(field.name.toLowerCase())).map((field) => field.name);
  const fixedNames: string[] = [];
  const fixedRightNames: string[] = [];
  for (const field of orderedFields.value) {
    const side = fixed.value[field.name.toLowerCase()];
    if (side === 'left') fixedNames.push(field.name);
    else if (side === 'right') fixedRightNames.push(field.name);
  }
  emit('change', { order: orders, hidden: hiddenNames, fixed: fixedNames, fixedRight: fixedRightNames });
}

function toggle(name: string, checked: boolean) {
  const key = name.toLowerCase();
  if (checked) hidden.value.delete(key);
  else hidden.value.add(key);
  hidden.value = new Set(hidden.value);
  publish();
}

function pinSide(name: string): 'left' | 'right' | '' {
  return fixed.value[name.toLowerCase()] ?? '';
}

function toggleFixed(name: string, side: 'left' | 'right') {
  const key = name.toLowerCase();
  const next = { ...fixed.value };
  if (next[key] === side) delete next[key];
  else next[key] = side;
  fixed.value = next;
  publish();
}

function move(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= names.value.length) return;
  const next = [...names.value];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  names.value = next;
  publish();
}

function reset() {
  const order = props.fields.map((field) => field.name);
  const defaultHidden = props.fields.filter((field) => field.visible === false).map((field) => field.name);
  const defaultFixed = props.fields.filter((field) => field.fixed === 'left').map((field) => field.name);
  const defaultFixedRight = props.fields.filter((field) => field.fixed === 'right').map((field) => field.name);
  emit('change', { order, hidden: defaultHidden, fixed: defaultFixed, fixedRight: defaultFixedRight });
  names.value = order;
  hidden.value = new Set(defaultHidden.map((name) => name.toLowerCase()));
  const nextFixed: Record<string, 'left' | 'right'> = {};
  for (const name of defaultFixed) nextFixed[name.toLowerCase()] = 'left';
  for (const name of defaultFixedRight) nextFixed[name.toLowerCase()] = 'right';
  fixed.value = nextFixed;
}

function onVisibleChange() {
  syncFromPrefs();
}
</script>

<style scoped>
.column-setting {
  width: 310px;
}
.column-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--n-text-color-3);
  font-size: 13px;
}
.column-list {
  max-height: 320px;
  overflow-y: auto;
}
.column-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 0;
}
</style>
