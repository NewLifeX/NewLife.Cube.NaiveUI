<template>
  <n-spin :show="loading">
    <n-alert v-if="error" type="error" :bordered="false" class="mb-3">{{ error }}</n-alert>
    <n-form :model="data" label-placement="top">
      <template v-for="group in groups" :key="group.category">
        <n-divider v-if="groups.length > 1" title-placement="left">{{ group.category }}</n-divider>
        <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
          <n-gi v-for="field in group.fields" :key="field.name" :span="isWideField(field) ? 2 : 1">
            <n-form-item
              :label="field.displayName || field.name"
              :required="!!field.required"
              :validation-status="fieldErrors[field.name] ? 'error' : undefined"
              :feedback="fieldErrors[field.name]"
            >
              <FieldInput
                :field="field"
                :value="data[keyOf(field)]"
                :upload-type="type"
                @update:value="(value: any) => (data[keyOf(field)] = value)"
              />
              <div v-if="field.description && field.description !== (field.displayName || field.name)" class="field-description">
                {{ field.description }}
              </div>
            </n-form-item>
          </n-gi>
        </n-grid>
      </template>
    </n-form>
    <n-space>
      <n-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</n-button>
      <n-button @click="reset">{{ t('common.reset') }}</n-button>
    </n-space>
  </n-spin>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { NAlert, NButton, NDivider, NForm, NFormItem, NGi, NGrid, NSpace, NSpin, useDialog, useMessage } from 'naive-ui';
import { ApiError, resolveModelKey, type DataField } from '@newlifex/cube';
import cubeApi from '@/api';
import FieldInput from '@/components/FieldInput.vue';
import { formatFieldErrors, normalizeFieldValue, validateFields } from '@/utils/form';
import { t } from '@/utils/i18n';

const props = defineProps<{
  /** 配置控制器路径，如 /Admin/Core */
  type: string;
}>();

const message = useMessage();
const dialog = useDialog();
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const fields = ref<DataField[]>([]);
const data = reactive<Record<string, unknown>>({});
const fieldErrors = reactive<Record<string, string>>({});
let snapshot = '';

function keyOf(field: DataField): string {
  return resolveModelKey(field, data);
}

function isWideField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  return ['textarea', 'html', 'markdown', 'json', 'richtext', 'code'].includes(itemType) || (field.typeName === 'String' && (field.length ?? 0) >= 300);
}

const groups = computed(() => {
  const map = new Map<string, DataField[]>();
  for (const field of fields.value) {
    const category = field.category || t('admin.singleConfig');
    if (!map.has(category)) map.set(category, []);
    map.get(category)!.push(field);
  }
  return Array.from(map.entries()).map(([category, list]) => ({ category, fields: list }));
});

function clearErrors() {
  Object.keys(fieldErrors).forEach((key) => delete fieldErrors[key]);
}

async function load() {
  if (!props.type) return;
  loading.value = true;
  error.value = '';
  try {
    const meta = await cubeApi.page.getPage(props.type, { refresh: true });
    const payload = (meta.data ?? {}) as Record<string, any>;
    fields.value = payload.editForm?.length ? payload.editForm : payload.addForm ?? [];
    const res = await cubeApi.page.getList(props.type, {});
    const raw = (res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : {}) as Record<string, unknown>;
    Object.keys(data).forEach((key) => delete data[key]);
    clearErrors();
    for (const field of fields.value) {
      const sourceKey = resolveModelKey(field, raw);
      if (sourceKey in raw) data[keyOf(field)] = raw[sourceKey];
    }
    snapshot = JSON.stringify(data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : t('common.failed');
  } finally {
    loading.value = false;
  }
}

async function save() {
  error.value = '';
  clearErrors();
  const errors = validateFields(fields.value, data);
  if (errors.length) {
    for (const item of errors) fieldErrors[item.field] = item.message;
    error.value = formatFieldErrors(errors);
    return;
  }
  saving.value = true;
  try {
    const payload: Record<string, unknown> = {};
    for (const field of fields.value) {
      const key = keyOf(field);
      if (key in data) payload[field.mapField || field.name] = normalizeFieldValue(field, data[key]);
    }
    await cubeApi.client.put(props.type, payload);
    message.success(t('admin.configSaved'));
    await load();
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) fieldErrors[item.field] = item.message;
      error.value = ex.message || t('common.failed');
    } else {
      error.value = ex instanceof Error ? ex.message : t('common.failed');
    }
  } finally {
    saving.value = false;
  }
}

function reset() {
  if (JSON.stringify(data) === snapshot) {
    void load();
    return;
  }
  dialog.warning({
    title: t('list.unsavedTitle'),
    content: t('list.unsavedMessage'),
    positiveText: t('common.reset'),
    negativeText: t('list.stay'),
    onPositiveClick: () => void load(),
  });
}

watch(() => props.type, () => void load());
onMounted(load);
</script>

<style scoped>
.mb-3 {
  margin-bottom: 12px;
}

.field-description {
  flex-basis: 100%;
  margin-top: 4px;
  color: var(--text-3);
  font-size: 12px;
}
</style>
