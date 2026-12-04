<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.specialPages') }}</h2>
        <p class="page-desc">H-06 · {{ t('admin.database') }} / {{ t('admin.model') }} / {{ t('admin.lov') }} / {{ t('admin.jobs') }} / {{ t('admin.widgets') }} / {{ t('admin.notifySend') }}</p>
      </div>
    </div>

    <n-grid :cols="'1 s:2 l:3'" :x-gap="16" :y-gap="16" responsive="screen">
      <n-gi v-for="item in entries" :key="item.path">
        <n-card size="small" hoverable class="board-card" @click="router.push(item.path)">
          <div class="board-head">
            <n-icon class="board-icon"><component :is="item.icon" /></n-icon>
            <span class="board-title">{{ t(item.label) }}</span>
            <n-tag v-if="item.tag" size="tiny" :bordered="false">{{ item.tag }}</n-tag>
          </div>
          <p class="board-desc">{{ item.description }}</p>
          <div class="board-foot">
            <span class="caption muted mono">{{ item.path }}</span>
            <n-button text type="primary" size="tiny">{{ t('admin.open') }}</n-button>
          </div>
        </n-card>
      </n-gi>
    </n-grid>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { NButton, NCard, NGi, NGrid, NIcon, NTag } from 'naive-ui';
import {
  CodeSlashOutline, CubeOutline, LayersOutline, SendOutline, ServerOutline, TimeOutline,
} from '@vicons/ionicons5';
import { t } from '@/utils/i18n';

const router = useRouter();

const entries = [
  { path: '/admin/db', label: 'admin.database', icon: ServerOutline, description: t('special.dbDesc'), tag: 'CFG' },
  { path: '/admin/model', label: 'admin.model', icon: CubeOutline, description: t('special.modelDesc'), tag: 'H-01' },
  { path: '/admin/lov', label: 'admin.lov', icon: LayersOutline, description: t('special.lovDesc'), tag: 'P2' },
  { path: '/admin/jobs', label: 'admin.jobs', icon: TimeOutline, description: t('special.jobDesc'), tag: 'H-01' },
  { path: '/admin/widgets', label: 'admin.widgets', icon: CodeSlashOutline, description: t('special.widgetDesc'), tag: 'P2' },
  { path: '/admin/notify-send', label: 'admin.notifySend', icon: SendOutline, description: t('special.notifyDesc'), tag: 'F-02' },
];
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.board-card {
  cursor: pointer;
  transition: border-color 0.15s;
}

.board-card:hover {
  border-color: var(--brand);
}

.board-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.board-icon {
  color: var(--brand);
  font-size: 18px;
}

.board-title {
  font-weight: 600;
  color: var(--text-1);
}

.board-desc {
  margin: 8px 0 12px;
  color: var(--text-3);
  font-size: 12px;
  min-height: 34px;
}

.board-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mt-4 {
  margin-top: 16px;
}
</style>

