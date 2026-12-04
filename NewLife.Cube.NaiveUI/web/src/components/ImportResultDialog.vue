<template>
  <n-modal
    :show="show"
    preset="card"
    :title="t('list.importTitle')"
    style="width: 680px; max-width: 96vw"
    @update:show="emit('update:show', $event)"
  >
    <n-space vertical :size="14">
      <n-alert :type="alertType" :bordered="false">{{ message }}</n-alert>

      <div v-if="report" class="import-summary">
        <div class="summary-item">
          <span class="label">{{ t('list.importTotal') }}</span>
          <b>{{ report.total }}</b>
        </div>
        <div class="summary-item success">
          <span class="label">{{ t('list.importSuccessRows') }}</span>
          <b>{{ report.success }}</b>
        </div>
        <div class="summary-item warning">
          <span class="label">{{ t('list.importInvalid') }}</span>
          <b>{{ report.invalid }}</b>
        </div>
        <div class="summary-item error">
          <span class="label">{{ t('list.importFailedRows') }}</span>
          <b>{{ report.failed }}</b>
        </div>
      </div>

      <template v-if="report && report.errors.length">
        <div class="error-head">
          <span class="caption muted">{{ t('list.importErrors') }}</span>
          <n-button size="tiny" @click="downloadErrors">{{ t('list.importDownloadErrors') }}</n-button>
        </div>
        <n-scrollbar x-scrollable style="max-height: 260px">
          <table class="import-error-table">
            <thead>
              <tr>
                <th style="width: 84px">{{ t('list.importRow') }}</th>
                <th style="width: 160px">{{ t('list.importSheet') }}</th>
                <th>{{ t('list.importReason') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in report.errors" :key="`${item.row}-${index}`">
                <td class="mono">{{ item.row > 0 ? item.row : t('list.importBatch') }}</td>
                <td>{{ item.sheet || '—' }}</td>
                <td class="reason">{{ item.message || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </n-scrollbar>
      </template>
      <n-empty v-else-if="report" :description="t('list.importNoErrors')" size="small" />

      <div class="caption muted">{{ t('list.importFormats') }}</div>
    </n-space>

    <template #footer>
      <n-space justify="end">
        <n-button type="primary" @click="emit('update:show', false)">{{ t('common.close') }}</n-button>
      </n-space>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NButton, NEmpty, NModal, NScrollbar, NSpace } from 'naive-ui';
import { downloadImportErrorCsv, type ImportReport } from '@/utils/importReport';
import { t } from '@/utils/i18n';

const props = defineProps<{
  show: boolean;
  ok: boolean;
  message: string;
  report: ImportReport | null;
}>();

const emit = defineEmits<{ (event: 'update:show', value: boolean): void }>();

const alertType = computed(() => {
  if (!props.ok) return 'error';
  return props.report && props.report.failed > 0 ? 'warning' : 'success';
});

function downloadErrors() {
  if (!props.report?.errors.length) return;
  downloadImportErrorCsv(
    props.report.errors,
    [t('list.importRow'), t('list.importSheet'), t('list.importReason')],
    t('list.importBatch'),
  );
}
</script>

<style scoped>
.import-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.summary-item {
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-fill);
}

.summary-item .label {
  display: block;
  margin-bottom: 2px;
  color: var(--text-3);
  font-size: 12px;
}

.summary-item b {
  color: var(--text-1);
  font-size: 18px;
  line-height: 1.2;
}

.summary-item.success b {
  color: var(--success);
}

.summary-item.warning b {
  color: var(--warning);
}

.summary-item.error b {
  color: var(--danger);
}

.error-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.import-error-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.import-error-table th,
.import-error-table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.import-error-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  color: var(--text-3);
  font-weight: 600;
  background: var(--bg-card);
}

.import-error-table .reason {
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 560px) {
  .import-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
