<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">{{ t('admin.settings') }}</h2>
        <p class="page-desc">{{ t('admin.singleConfig') }} 6 · {{ t('admin.listConfig') }} 4 · PUT apiPrefix</p>
      </div>
      <n-button :loading="refreshing" @click="refresh">{{ t('admin.refreshMeta') }}</n-button>
    </div>

    <div class="settings-layout">
      <n-card size="small" class="settings-nav">
        <div class="nav-group">{{ t('admin.singleConfig') }}</div>
        <div
          v-for="item in singleConfigs"
          :key="item.type"
          :class="['nav-item', { active: item.type === currentType }]"
          role="button"
          tabindex="0"
          @click="select(item.type)"
          @keydown.enter.prevent="select(item.type)"
        >
          <n-icon><component :is="item.icon" /></n-icon>
          <span>{{ t(item.label) }}</span>
        </div>
        <div class="nav-group">{{ t('admin.listConfig') }}</div>
        <div
          v-for="item in listConfigs"
          :key="item.type"
          class="nav-item"
          role="button"
          tabindex="0"
          @click="openList(item.type)"
          @keydown.enter.prevent="openList(item.type)"
        >
          <n-icon><component :is="item.icon" /></n-icon>
          <span>{{ t(item.label) }}</span>
          <n-icon class="nav-arrow"><OpenOutline /></n-icon>
        </div>
      </n-card>

      <n-card size="small" class="settings-body">
        <div class="body-head">
          <div>
            <div class="body-title">{{ t(currentLabel) }}</div>
            <div class="caption muted">{{ currentType }} · GET /meta + GET apiPrefix</div>
          </div>
          <n-tag v-if="!currentType" size="small" :bordered="false">CFG</n-tag>
        </div>
        <ConfigPanel v-if="currentType" :key="`${currentType}-${panelKey}`" :type="currentType" />
        <n-empty v-else :description="t('admin.openFullList')" />
      </n-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NCard, NEmpty, NIcon, NTag } from 'naive-ui';
import {
  CashOutline, CodeSlashOutline, ColorPaletteOutline, DocumentTextOutline, GridOutline, KeyOutline,
  MailOutline, OpenOutline, PhonePortraitOutline, SettingsOutline, ShieldCheckmarkOutline,
} from '@vicons/ionicons5';
import ConfigPanel from '@/components/ConfigPanel.vue';
import { t } from '@/utils/i18n';

const router = useRouter();
const refreshing = ref(false);

const singleConfigs = [
  { type: '/Admin/Core', label: 'admin.coreConfig', icon: SettingsOutline },
  { type: '/Admin/Cube', label: 'admin.cubeConfig', icon: GridOutline },
  { type: '/Admin/NaiveUI', label: 'admin.naiveConfig', icon: ColorPaletteOutline },
  { type: '/Admin/Star', label: 'admin.starConfig', icon: CashOutline },
  { type: '/Admin/Sys', label: 'admin.sysConfig', icon: ShieldCheckmarkOutline },
  { type: '/Admin/XCode', label: 'admin.xcodeConfig', icon: CodeSlashOutline },
];

const listConfigs = [
  { type: '/Admin/MailConfig', label: 'admin.mailConfig', icon: MailOutline },
  { type: '/Admin/SmsConfig', label: 'admin.smsConfig', icon: PhonePortraitOutline },
  { type: '/Admin/OAuthConfig', label: 'admin.oauthConfig', icon: KeyOutline },
  { type: '/Admin/Parameter', label: 'admin.parameterConfig', icon: DocumentTextOutline },
];

const currentType = ref(singleConfigs[0].type);
const panelKey = ref(0);
const currentLabel = computed(() => singleConfigs.find((item) => item.type === currentType.value)?.label ?? 'admin.coreConfig');

function select(type: string) {
  currentType.value = type;
}

function openList(type: string) {
  void router.push(type);
}

function refresh() {
  refreshing.value = true;
  panelKey.value += 1;
  setTimeout(() => (refreshing.value = false), 300);
}
</script>

<style scoped>
.admin-page {
  padding: 0 4px 16px;
}

.settings-layout {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 16px;
}

.settings-nav {
  align-self: start;
}

.nav-group {
  margin: 12px 0 6px;
  color: var(--text-3);
  font-size: 12px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius);
  color: var(--text-2);
  cursor: pointer;
  font-size: 13px;
}

.nav-item:hover {
  background: var(--bg-hover);
}

.nav-item.active {
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: 500;
}

.nav-arrow {
  margin-inline-start: auto;
  color: var(--text-4);
}

.body-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 12px;
}

.body-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
}

@media (max-width: 900px) {
  .settings-layout {
    grid-template-columns: 1fr;
  }
}
</style>
