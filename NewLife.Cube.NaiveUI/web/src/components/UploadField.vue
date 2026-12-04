<template>
  <div class="upload-field">
    <div v-if="isImage && value" class="upload-preview">
      <img :src="String(value)" alt="" />
    </div>
    <div class="upload-actions">
      <n-input
        :value="String(value ?? '')"
        :disabled="disabled"
        :placeholder="isImage ? t('field.imageUrl') : t('field.fileUrl')"
        clearable
        @update:value="(v: string) => emit('update:value', v)"
      >
        <template #prefix>
          <n-icon :component="isImage ? ImageOutline : AttachOutline" />
        </template>
      </n-input>
      <n-button v-if="!disabled" :loading="uploading" @click="chooseFile">{{ t('common.upload') }}</n-button>
      <n-button v-if="value && !isImage" text tag="a" :href="String(value)" target="_blank">{{ t('common.download') }}</n-button>
    </div>
    <input ref="inputRef" type="file" class="upload-input" :accept="accept" @change="onFileChange" />
    <div class="upload-hint caption muted">{{ hint }}</div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/utils/i18n';
import { computed, ref } from 'vue';
import { useMessage } from 'naive-ui';
import { AttachOutline, ImageOutline } from '@vicons/ionicons5';
import type { DataField } from '@newlifex/cube';
import cubeApi from '@/api';

const props = defineProps<{
  field: DataField;
  value?: unknown;
  disabled?: boolean;
  /** 实体路径（上传接口 = {typePath}/attachments）；为空时仅允许手填地址 */
  uploadType?: string;
  /** 主记录主键，编辑场景关联附件 */
  recordId?: number | string;
  /** 客户端大小上限（MB），默认 10；后端 UploadMaxSize 会再次校验 */
  maxSizeMb?: number;
}>();

const emit = defineEmits<{
  (e: 'update:value', v: string): void;
}>();

const message = useMessage();
const inputRef = ref<HTMLInputElement | null>(null);
const uploading = ref(false);

const itemType = computed(() => (props.field.itemType ?? '').trim().toLowerCase());
const isImage = computed(() => itemType.value.startsWith('image') || itemType.value === 'avatar' || itemType.value === 'photo');
const accept = computed(() => (isImage.value ? 'image/*' : undefined));
const maxSizeMb = computed(() => props.maxSizeMb ?? 10);
const hint = computed(() => `${isImage.value ? t('field.image') : t('field.attachment')} · ${t('field.maxSizeHint', maxSizeMb.value)}`);

function chooseFile() {
  inputRef.value?.click();
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!props.uploadType) {
    message.warning(t('field.uploadUnsupported'));
    return;
  }
  if (file.size > maxSizeMb.value * 1024 * 1024) {
    message.error(t('field.sizeExceeded', maxSizeMb.value));
    return;
  }
  if (isImage.value && !file.type.startsWith('image/')) {
    message.error(t('field.imageOnly'));
    return;
  }
  uploading.value = true;
  try {
    const res = await cubeApi.page.uploadFile(props.uploadType, file, {
      id: props.recordId == null ? undefined : Number(props.recordId),
      title: props.field.displayName,
    });
    const path = (res.data as { filePath?: string } | null)?.filePath;
    if (path) {
      emit('update:value', path);
      message.success(t('common.uploaded'));
    } else {
      message.error(res.message || t('common.uploadFailed'));
    }
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : t('common.uploadFailed'));
  } finally {
    uploading.value = false;
  }
}
</script>

<style scoped>
.upload-field {
  width: 100%;
}
.upload-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.upload-actions :deep(.n-input) {
  flex: 1;
}
.upload-preview {
  margin-bottom: 6px;
}
.upload-preview img {
  max-width: 96px;
  max-height: 96px;
  border-radius: 4px;
  border: 1px solid var(--n-border-color);
}
.upload-input {
  display: none;
}

.upload-hint {
  margin-top: 4px;
}
</style>
