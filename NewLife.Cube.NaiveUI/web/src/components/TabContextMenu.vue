<script setup lang="ts">
/**
 * 页签右键菜单。
 *
 * 右键目标页签（或按菜单键 / Shift+F10）打开；刷新、关闭当前、关闭其他、关闭全部
 * 始终作用于目标页签。菜单由 Naive UI 定位并自动收拢到视口内。
 */
import { computed, h, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { NDropdown, NIcon, type DropdownOption } from 'naive-ui';
import { CloseCircle, CloseCircleOutline, CloseOutline, RefreshOutline } from '@vicons/ionicons5';
import type { TabItem } from '@newlifex/cube';
import { getTabMenuState, type TabMenuAction } from '@/utils/tabMenu';
import { t } from '@/utils/i18n';

const props = defineProps<{
  /** 当前已打开的页签 */
  tabs: TabItem[];
}>();

const emit = defineEmits<{
  /** 选择了菜单动作及目标页签 */
  select: [action: TabMenuAction, targetId: string];
}>();

const visible = ref(false);
const targetId = ref('');
const position = ref({ x: 0, y: 0 });
let listening = false;

const state = computed(() => getTabMenuState(props.tabs, targetId.value));
const options = computed<DropdownOption[]>(() => [
  {
    label: t('tabs.refreshCurrent'),
    key: 'refresh',
    disabled: !state.value.refresh,
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(RefreshOutline)),
  },
  { type: 'divider', key: 'tabs-divider' },
  {
    label: t('tabs.close'),
    key: 'close',
    disabled: !state.value.close,
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(CloseOutline)),
  },
  {
    label: t('tabs.closeOthers'),
    key: 'closeOthers',
    disabled: !state.value.closeOthers,
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(CloseCircleOutline)),
  },
  {
    label: t('tabs.closeAll'),
    key: 'closeAll',
    disabled: !state.value.closeAll,
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(CloseCircle)),
  },
]);

/**
 * 在指定页签上打开菜单。
 *
 * @param event 触发事件；鼠标右键使用指针位置，键盘使用目标元素底边
 * @param tab 目标页签
 */
function open(event: MouseEvent | KeyboardEvent, tab: TabItem) {
  event.preventDefault();
  event.stopPropagation();

  if ('clientX' in event && event.type === 'contextmenu') {
    position.value = { x: event.clientX, y: event.clientY };
  } else {
    const anchor = event.currentTarget as HTMLElement | null;
    const rect = anchor?.getBoundingClientRect();
    position.value = rect ? { x: rect.left + 4, y: rect.bottom } : { x: 0, y: 0 };
  }

  targetId.value = tab.id;
  visible.value = true;
  void nextTick(addListeners);
}

/** 关闭菜单 */
function close() {
  visible.value = false;
  targetId.value = '';
  removeListeners();
}

function onUpdateShow(value: boolean) {
  if (value) visible.value = true;
  else close();
}

function onSelect(key: string | number) {
  const action = String(key) as TabMenuAction;
  if (!['refresh', 'close', 'closeOthers', 'closeAll'].includes(action)) return;
  const id = targetId.value;
  close();
  emit('select', action, id);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close();
}

function addListeners() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('scroll', close, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
}

function removeListeners() {
  if (!listening || typeof window === 'undefined') return;
  listening = false;
  document.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('scroll', close, true);
  window.removeEventListener('resize', close);
  window.removeEventListener('blur', close);
}

watch(
  () => props.tabs,
  (tabs) => {
    if (visible.value && !tabs.some((tab) => tab.id === targetId.value)) close();
  },
);

onBeforeUnmount(removeListeners);

defineExpose({ open, close });
</script>

<template>
  <n-dropdown
    trigger="manual"
    placement="bottom-start"
    :show="visible"
    :x="position.x"
    :y="position.y"
    :options="options"
    :animated="false"
    @select="onSelect"
    @update:show="onUpdateShow"
    @clickoutside="close"
  >
    <span class="tab-context-anchor" aria-hidden="true" />
  </n-dropdown>
</template>

<style scoped>
.tab-context-anchor {
  display: none;
}
</style>
