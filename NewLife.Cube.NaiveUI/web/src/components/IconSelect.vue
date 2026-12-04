<template>
  <n-popover trigger="click" placement="bottom-start" :disabled="disabled">
    <template #trigger>
      <div class="icon-select">
        <n-input
          :value="value ?? ''"
          :disabled="disabled"
          :placeholder="t('field.iconPlaceholder')"
          clearable
          @update:value="(v: string) => emit('update:value', v)"
        >
          <template #prefix>
            <n-icon v-if="iconComponent" :component="iconComponent" />
            <n-icon v-else><AppsOutline /></n-icon>
          </template>
        </n-input>
      </div>
    </template>
    <div class="icon-grid">
      <button
        v-for="name in icons"
        :key="name"
        type="button"
        class="icon-cell"
        :class="{ active: name === value }"
        :title="name"
        :data-icon="name"
        @click="pick(name)"
      >
        <n-icon v-if="resolveIconComponent(name)" :component="resolveIconComponent(name)" />
      </button>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { computed } from 'vue';
import { AppsOutline } from '@vicons/ionicons5';
import { iconOptions, resolveIconComponent } from '@/utils/icons';

const props = defineProps<{
  value?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:value', v: string): void;
}>();

const icons = iconOptions();
const iconComponent = computed(() => resolveIconComponent(props.value));

function pick(name: string) {
  emit('update:value', name);
}
</script>

<style scoped>
.icon-select {
  width: 100%;
}
.icon-grid {
  display: grid;
  grid-template-columns: repeat(6, 32px);
  gap: 6px;
  max-height: 200px;
  overflow-y: auto;
}
.icon-cell {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--n-border-color);
  border-radius: 4px;
  background: var(--n-color);
  cursor: pointer;
  color: var(--n-text-color);
}
.icon-cell:hover,
.icon-cell.active {
  border-color: var(--n-primary-color);
  color: var(--n-primary-color);
}
</style>
