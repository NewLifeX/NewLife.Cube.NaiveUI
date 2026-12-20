<template>
  <div class="home-page">
    <n-spin :show="loading && !view">
      <n-result v-if="error && !view" status="error" :title="t('home.loadFailed')" :description="error">
        <template #footer>
          <n-button type="primary" @click="reload">{{ t('common.retry') }}</n-button>
        </template>
      </n-result>

      <template v-else>
        <section class="banner">
          <div>
            <h2 class="banner-title">{{ greeting }}，{{ view?.displayName || '-' }}</h2>
            <p class="banner-sub">{{ today }}<span v-if="view?.roleText"> · {{ view.roleText }}</span></p>
          </div>
          <n-space>
            <n-button v-if="canDiagnose" secondary type="primary" @click="openDiagnose">{{ t('admin.aiDiagnose') }}</n-button>
            <n-button v-if="!layoutEditing" secondary @click="startLayoutEdit">{{ t('home.editLayout') }}</n-button>
            <template v-else>
              <n-button secondary :loading="savingLayout" @click="saveLayoutChanges">{{ t('home.saveLayout') }}</n-button>
              <n-button secondary :loading="savingLayout" @click="resetLayoutChanges">{{ t('home.resetLayout') }}</n-button>
              <n-button quaternary @click="cancelLayoutEdit">{{ t('home.finishLayout') }}</n-button>
            </template>
            <n-button :loading="loading" secondary @click="reload">{{ t('common.refresh') }}</n-button>
          </n-space>
        </section>

        <n-alert v-if="layoutTip" class="banner-alert" type="info" :show-icon="true" :bordered="false">{{ layoutTip }}</n-alert>

        <div v-if="layoutEditing && hiddenWidgets.length" class="hidden-widgets">
          <div class="hidden-title">{{ t('home.hiddenWidgets') }}</div>
          <n-space>
            <n-tag v-for="widget in hiddenWidgets" :key="widget.name" class="hidden-tag" @click="restoreWidget(widget.name)">
              {{ widget.title }}（{{ t('home.clickRestore') }}）
            </n-tag>
          </n-space>
        </div>

        <n-alert v-if="error" class="banner-alert" type="warning" :show-icon="true" :bordered="false">
          {{ error }}
        </n-alert>

        <n-grid v-if="view?.kpis.length" class="kpis" :cols="kpiCols" :x-gap="16" :y-gap="16" responsive="screen">
          <n-gi v-for="kpi in view.kpis" :key="kpi.name">
            <n-card :class="['kpi', `kpi-${kpi.color}`]" hoverable @click="openKpi(kpi.url)">
              <div class="kpi-top">
                <span class="kpi-label">{{ kpi.label }}</span>
                <span class="kpi-dot" />
              </div>
              <div class="kpi-value">{{ kpi.value }}</div>
              <div v-if="kpi.trend" class="kpi-trend">{{ kpi.trend }}</div>
            </n-card>
          </n-gi>
        </n-grid>

        <n-grid v-if="visibleWidgets.length" class="widgets" :cols="12" :x-gap="16" :y-gap="16" responsive="screen" item-responsive>
          <n-gi
            v-for="widget in visibleWidgets"
            :key="widget.name"
            :span="widgetSpan(widget.cols)"
            :draggable="layoutEditing"
            @dragstart="onDragStart(widget.name)"
            @dragover.prevent
            @drop="onDropOn(widget.name)"
          >
            <n-card size="small" class="widget" :data-widget="widget.name">
              <template #header>
                <div class="widget-header">
                  <span>{{ widget.title }}</span>
                  <n-space :size="6">
                    <n-button
                      v-if="widget.kind === 'monitor'"
                      text
                      size="tiny"
                      :title="t('common.refresh')"
                      @click="pollMonitor"
                    >
                      {{ t('common.refresh') }}
                    </n-button>
                    <n-button v-if="layoutEditing" text size="tiny" @click="hideWidget(widget.name)">{{ t('home.hide') }}</n-button>
                  </n-space>
                </div>
              </template>
              <!-- 监控曲线 -->
              <template v-if="widget.kind === 'monitor'">
                <div v-if="monitorPoints.length" class="monitor">
                  <svg :viewBox="`0 0 ${chart.width} ${chart.height}`" class="monitor-chart" preserveAspectRatio="none">
                    <polyline class="line-cpu" :points="chart.cpuPoints" />
                    <polyline class="line-mem" :points="chart.memPoints" />
                  </svg>
                  <div class="monitor-legend">
                    <span class="legend-cpu">CPU {{ latestMonitor?.cpu ?? 0 }}%</span>
                    <span class="legend-mem">{{ t('home.memory') }} {{ latestMonitor?.memory ?? 0 }}%</span>
                    <span v-if="latestMonitor?.memUsed != null && latestMonitor?.memTotal" class="legend-total">
                      {{ latestMonitor.memUsed }} / {{ latestMonitor.memTotal }} MB
                    </span>
                  </div>
                </div>
                <n-empty v-else :description="t('home.monitorCollecting')" size="small" />
              </template>

              <!-- 个人信息 -->
              <template v-else-if="widget.kind === 'profile' && widget.profile">
                <div class="profile-head">
                  <n-avatar round :size="44">{{ widget.profile.initial }}</n-avatar>
                  <div>
                    <div class="profile-name">{{ widget.profile.displayName }}</div>
                    <div class="profile-tags">
                      <n-tag size="small" :type="widget.profile.online ? 'success' : 'default'">
                        {{ widget.profile.online ? t('nav.online') : t('nav.offline') }}
                      </n-tag>
                      <n-tag v-for="role in widget.profile.roles" :key="role" size="small">{{ role }}</n-tag>
                    </div>
                  </div>
                </div>
                <div class="profile-grid">
                  <div v-for="(row, index) in widget.profile.rows" :key="row.key" class="profile-cell">
                    <span class="profile-label">{{ profileLabels[index] || row.key }}</span>
                    <span class="profile-value">{{ profileText(row.text) }}</span>
                  </div>
                </div>
                <n-button text type="primary" size="small" class="profile-link" @click="router.push('/account/profile')">
                  {{ t('nav.profile') }}
                </n-button>
              </template>

              <!-- 快捷入口 -->
              <template v-else-if="widget.kind === 'quickLinks'">
                <div v-if="widget.links?.length" class="links">
                  <router-link v-for="link in widget.links" :key="link.url" :to="link.url" class="link">
                    <n-icon class="link-icon" :component="quickIcon(link)" />
                    <span class="link-text">{{ link.name }}</span>
                  </router-link>
                </div>
                <n-empty v-else :description="t('home.noQuickLinks')" size="small" />
              </template>

              <!-- 登录与在线 -->
              <template v-else-if="widget.kind === 'loginLog'">
                <div class="loginlog">
                  <section>
                    <h4>{{ t('home.recentLogin') }}</h4>
                    <ul v-if="widget.logins?.length">
                      <li v-for="(item, index) in widget.logins" :key="`login-${index}`">
                        <span>{{ item.title }}</span>
                        <span class="muted">{{ item.subtitle }}</span>
                        <time>{{ item.time }}</time>
                      </li>
                    </ul>
                    <n-empty v-else :description="t('home.noLoginLog')" size="small" />
                  </section>
                  <section>
                    <h4>{{ t('home.onlineUsers') }}</h4>
                    <ul v-if="widget.onlines?.length">
                      <li v-for="(item, index) in widget.onlines" :key="`online-${index}`">
                        <span>{{ item.title }}</span>
                        <span class="muted">{{ item.subtitle }}</span>
                        <time>{{ item.time }}</time>
                      </li>
                    </ul>
                    <n-empty v-else :description="t('home.noOnline')" size="small" />
                  </section>
                </div>
              </template>

              <!-- 键值卡 -->
              <n-descriptions v-else-if="widget.kind === 'kv' && widget.rows?.length" :column="1" size="small" label-placement="left">
                <n-descriptions-item v-for="row in widget.rows" :key="row.key" :label="row.key">
                  <a v-if="row.link" :href="row.link.href" :target="row.link.external ? '_blank' : undefined" rel="noopener noreferrer">
                    {{ row.link.text }}
                  </a>
                  <span v-else>{{ row.text }}</span>
                </n-descriptions-item>
              </n-descriptions>

              <p v-else-if="widget.kind === 'text'" class="text">{{ widget.text }}</p>

              <n-empty v-else :description="t('common.empty')" size="small" />
            </n-card>
          </n-gi>
        </n-grid>

        <n-empty v-if="view && !view.hasContent" class="empty" :description="t('home.noData')" />
      </template>
    </n-spin>

    <!-- E-03：AI 诊断（管理员，SSE 流式报告） -->
    <n-modal v-model:show="diagnoseVisible" preset="card" :title="t('admin.aiDiagnose')" style="width: 760px; max-width: 96vw" @after-leave="stopDiagnose">
      <n-space vertical :size="10">
        <n-alert v-if="diagnoseError" type="error" :bordered="false">{{ diagnoseError }}</n-alert>
        <n-space align="center">
          <n-button type="primary" :loading="diagnosing" @click="startDiagnose">{{ diagnosing ? t('home.diagnosing') : t('admin.startDiagnose') }}</n-button>
          <n-button :disabled="!diagnosing" @click="stopDiagnose">{{ t('admin.stopDiagnose') }}</n-button>
          <span class="caption muted">{{ t('home.diagnoseHint') }}</span>
        </n-space>
        <div class="diagnose-output" v-html="diagnoseHtml"></div>
      </n-space>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue';
import { useRouter } from 'vue-router';
import {
  appendMonitorPoint,
  buildMonitorChart,
  buildWorkbenchView,
  buildWidgetLayout,
  createWidgetLayoutLoader,
  createWorkbenchLoader,
  mergeWidgetsWithLayout,
  moveWidget,
  MONITOR_POLL_INTERVAL,
  type MonitorPoint,
  type WidgetLayoutMap,
  type WorkbenchData,
  type WorkbenchLink,
  type WorkbenchWidgetView,
} from '@newlifex/cube';
import api from '@/api';
import { useUserStore } from '@/stores/user';
import { useAppStore } from '@/stores/app';
import { resolveIconComponent } from '@/utils/icons';
import { renderMarkdown } from '@/utils/markdown';
import { flattenMenus } from '@/utils/menu';
import { t } from '@/utils/i18n';

const router = useRouter();
const userStore = useUserStore();
const appStore = useAppStore();

// ── AI 诊断（E-03）──
const diagnoseVisible = ref(false);
const diagnosing = ref(false);
const diagnoseText = ref('');
const diagnoseError = ref('');
const diagnoseHtml = computed(() => renderMarkdown(diagnoseText.value));
let diagnoseSource: EventSource | null = null;

const canDiagnose = computed(() => !!userStore.userInfo?.isSystemAdmin && appStore.siteConfig?.features?.ai?.enabled !== false);

function openDiagnose() {
  diagnoseVisible.value = true;
  diagnoseText.value = '';
  diagnoseError.value = '';
}

async function startDiagnose() {
  stopDiagnose();
  diagnoseText.value = '';
  diagnoseError.value = '';
  diagnosing.value = true;
  try {
    const source = new EventSource('/api/Admin/Index/AiDiagnose');
    diagnoseSource = source;
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { type?: string; content?: string; message?: string };
        if (payload.type === 'text' && payload.content) diagnoseText.value += payload.content;
        else if (payload.type === 'error') diagnoseError.value = payload.message || 'AI diagnose failed';
        else if (payload.type === 'done') stopDiagnose();
      } catch {
        /* 忽略非 JSON 事件 */
      }
    };
    source.onerror = () => {
      if (!diagnoseText.value && !diagnoseError.value) diagnoseError.value = t('home.aiUnavailable');
      stopDiagnose();
    };
  } catch (ex) {
    diagnoseError.value = ex instanceof Error ? ex.message : String(ex);
    stopDiagnose();
  }
}

function stopDiagnose() {
  diagnoseSource?.close();
  diagnoseSource = null;
  diagnosing.value = false;
}
const loader = createWorkbenchLoader(api);
const layoutLoader = createWidgetLayoutLoader(api);

const raw = ref<WorkbenchData | null>(null);
const loading = ref(false);
const error = ref('');
const monitorPoints = ref<MonitorPoint[]>([]);

// --- 卡片布局：拖动排序 / 隐藏 / 持久化 ---
const layout = ref<WidgetLayoutMap>({});
const visibleWidgets = ref<WorkbenchWidgetView[]>([]);
const hiddenWidgets = ref<WorkbenchWidgetView[]>([]);
const layoutEditing = ref(false);
const savingLayout = ref(false);
const draggingName = ref('');
const layoutTip = ref('');
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;

const view = computed(() => {
  if (!raw.value) return null;
  // 后端把已隐藏的卡片放在 hiddenWidgets，合并后才能在工作台里恢复
  const hidden = (raw.value as WorkbenchData & { hiddenWidgets?: WorkbenchData['widgets'] }).hiddenWidgets ?? [];
  const data: WorkbenchData = { ...raw.value, widgets: [...(raw.value.widgets ?? []), ...hidden] };
  return buildWorkbenchView(data);
});
const latestMonitor = computed(() => monitorPoints.value[monitorPoints.value.length - 1] ?? null);
const chart = computed(() => buildMonitorChart(monitorPoints.value, 320, 120));
/** KPI 数量不是 4 的整数倍时按 3 列排，避免第二行只剩一两张卡片显得空 */
const kpiCols = computed(() => {
  const count = view.value?.kpis.length ?? 0;
  return count > 4 && count % 4 !== 0 ? '1 s:2 m:3 l:3' : '1 s:2 m:4 l:4';
});

/** 窄屏卡片占满一行，中屏两列，宽屏恢复设计稿列宽 */
function widgetSpan(cols: number): string {
  return cols <= 4 ? `12 m:6 l:${cols}` : `12 l:${cols}`;
}

const today = computed(() =>
  new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }),
);
const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return t('home.greeting.night');
  if (hour < 12) return t('home.greeting.morning');
  if (hour < 14) return t('home.greeting.noon');
  if (hour < 18) return t('home.greeting.afternoon');
  return t('home.greeting.evening');
});

const profileLabels = computed(() => [
  t('account.logins'),
  t('home.lastLogin'),
  t('home.loginAddress'),
  t('account.registerTime'),
]);

/** 空值统一显示为破折号，避免个人信息卡出现半角 "-" */
function profileText(text?: string | null): string {
  const value = (text ?? '').trim();
  return !value || value === '-' ? '—' : value;
}

// ── 快捷入口图标：菜单 icon → 路径语义 → 通用图标 ──
const SEMANTIC_ICON_RULES: Array<[RegExp, string]> = [
  [/tenant/, 'icon-user-group'],
  [/user|account|member/, 'icon-user'],
  [/role|permission|auth/, 'icon-shield'],
  [/menu/, 'icon-menu'],
  [/cron|job|task|schedule/, 'icon-time'],
  [/file|upload|folder/, 'icon-folder'],
  [/database|xcode|\bdb\b/, 'icon-storage'],
  [/lov|tag/, 'icon-list'],
  [/notify|message|bell/, 'icon-notification'],
  [/log|audit|trace/, 'icon-time'],
  [/depart|dept|organ/, 'icon-business'],
  [/school|student|class|grade/, 'icon-school'],
  [/test/, 'icon-construct'],
  [/setting|config/, 'icon-settings'],
];

/** 后端菜单常直接存 Element Plus 图标名（User/Avatar/Timer…），先归一化再走统一映射 */
const VENDOR_ICON_ALIASES: Record<string, string> = {
  user: 'icon-user',
  avatar: 'icon-user-group',
  userfilled: 'icon-user-group',
  circleplus: 'icon-add',
  menu: 'icon-menu',
  operation: 'icon-list',
  timer: 'icon-time',
  databoard: 'icon-storage',
  dataanalysis: 'icon-bar-chart',
  setting: 'icon-settings',
  tools: 'icon-construct',
  files: 'icon-folder',
  folder: 'icon-folder',
  bell: 'icon-notification',
  message: 'icon-mail',
  house: 'icon-home',
  document: 'icon-document',
  lock: 'icon-lock',
};

function normalizeQuickUrl(url?: string): string {
  const text = (url ?? '').trim().replace(/^~+/, '');
  if (!text) return '';
  return (text.startsWith('/') ? text : `/${text}`).replace(/\/+$/, '').toLowerCase();
}

/** 后端图标可能是 "fa-solid fa-user" 这类多 class 字符串，逐个 token 解析 */
function resolveQuickIcon(raw?: string): Component | undefined {
  const text = (raw ?? '').trim().toLowerCase();
  if (!text) return undefined;
  const alias = VENDOR_ICON_ALIASES[text.replace(/[\s_-]+/g, '')];
  if (alias) return resolveIconComponent(alias);
  const parts = text.split(/\s+/).filter(Boolean);
  for (const part of [...parts].reverse()) {
    const icon = resolveIconComponent(part);
    if (icon) return icon;
  }
  return undefined;
}

const menuIcons = computed(() => {
  const map = new Map<string, string>();
  for (const item of flattenMenus(userStore.menus ?? [])) {
    const url = normalizeQuickUrl(item.url);
    if (url && item.icon) map.set(url, item.icon);
  }
  return map;
});

function quickIcon(link: WorkbenchLink): Component {
  const semantic = SEMANTIC_ICON_RULES.find(([pattern]) => pattern.test(normalizeQuickUrl(link.url)))?.[1];
  return (
    resolveQuickIcon(semantic) ??
    resolveQuickIcon(link.icon) ??
    resolveQuickIcon(menuIcons.value.get(normalizeQuickUrl(link.url))) ??
    resolveIconComponent('icon-apps')!
  );
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const result = await loader.load();
    if (result.data) {
      raw.value = result.data;
      if (!layoutEditing.value) {
        layout.value = await layoutLoader.load();
        // 使用合并 hiddenWidgets 后的视图，保证隐藏卡片可在编辑模式下恢复
        applyLayout(view.value?.widgets ?? []);
      }
    } else error.value = result.error || t('home.loadFailed');
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : String(ex);
  } finally {
    loading.value = false;
  }
}

async function pollMonitor(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    monitorPoints.value = appendMonitorPoint(monitorPoints.value, await loader.pollMonitor());
  } catch {
    // 监控曲线属于增强信息，单次失败不打断工作台主流程
  } finally {
    polling = false;
  }
}

function startPolling(): void {
  if (timer) return;
  void pollMonitor();
  timer = setInterval(() => void pollMonitor(), MONITOR_POLL_INTERVAL);
}

function stopPolling(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

async function reload(): Promise<void> {
  await load();
  if (view.value?.hasChartWidget) {
    void pollMonitor();
    startPolling();
  } else stopPolling();
}

// --- 卡片布局 ---
function applyLayout(widgets: WorkbenchWidgetView[]): void {
  const merged = mergeWidgetsWithLayout(widgets, layout.value);
  visibleWidgets.value = merged.visible;
  hiddenWidgets.value = merged.hidden;
}

function startLayoutEdit(): void {
  layoutEditing.value = true;
  layoutTip.value = t('home.dragHint');
}

function cancelLayoutEdit(): void {
  layoutEditing.value = false;
  layoutTip.value = '';
  if (view.value) applyLayout(view.value.widgets);
}

function onDragStart(name: string): void {
  draggingName.value = name;
}

function onDropOn(target: string): void {
  if (!layoutEditing.value || !draggingName.value) return;
  visibleWidgets.value = moveWidget(visibleWidgets.value, draggingName.value, target);
  draggingName.value = '';
}

function hideWidget(name: string): void {
  const index = visibleWidgets.value.findIndex((item) => item.name === name);
  if (index < 0) return;
  const [widget] = visibleWidgets.value.splice(index, 1);
  hiddenWidgets.value.push(widget);
}

function restoreWidget(name: string): void {
  const index = hiddenWidgets.value.findIndex((item) => item.name === name);
  if (index < 0) return;
  const [widget] = hiddenWidgets.value.splice(index, 1);
  visibleWidgets.value.push(widget);
}

async function saveLayoutChanges(): Promise<void> {
  savingLayout.value = true;
  try {
    const map = buildWidgetLayout(visibleWidgets.value, hiddenWidgets.value);
    layoutTip.value = (await layoutLoader.save(map)) ? t('home.layoutSaved') : t('home.layoutSaveFailed');
    if (layoutTip.value === t('home.layoutSaved')) layout.value = map;
  } finally {
    savingLayout.value = false;
  }
}

async function resetLayoutChanges(): Promise<void> {
  savingLayout.value = true;
  try {
    if (await layoutLoader.reset()) {
      layout.value = {};
      layoutTip.value = t('home.layoutReset');
      if (view.value) applyLayout(view.value.widgets);
    } else {
      layoutTip.value = t('home.layoutResetFailed');
    }
  } finally {
    savingLayout.value = false;
  }
}

function openKpi(url?: string): void {
  if (url) void router.push(url);
}

onMounted(async () => {
  await load();
  if (view.value?.hasChartWidget) startPolling();
});

onBeforeUnmount(() => {
  stopPolling();
  stopDiagnose();
});
</script>

<style scoped>
.home-page {
  padding: 8px;
}

.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  padding: 18px 20px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 6px;
}

.banner-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.banner-sub {
  margin: 4px 0 0;
  color: var(--text-3);
  font-size: 13px;
}

.banner-alert {
  margin-bottom: 16px;
}

.kpis,
.widgets {
  margin-bottom: 16px;
}

.kpi {
  cursor: default;
  position: relative;
  overflow: hidden;
  border: 1px solid var(--border);
}

.kpi::after {
  content: '';
  position: absolute;
  inset-inline-end: -18px;
  inset-block-start: -18px;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: rgba(24, 160, 88, 0.08);
  pointer-events: none;
}

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #2080f0;
  box-shadow: 0 0 0 4px rgba(32, 128, 240, 0.12);
}

.kpi-label {
  color: var(--text-3);
  font-size: 13px;
}

.kpi-value {
  margin-top: 10px;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.kpi-trend {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-3);
}

.kpi-blue .kpi-dot {
  background: #2080f0;
  box-shadow: 0 0 0 4px rgba(32, 128, 240, 0.12);
}

.kpi-green .kpi-dot {
  background: #18a058;
  box-shadow: 0 0 0 4px rgba(24, 160, 88, 0.12);
}

.kpi-cyan .kpi-dot {
  background: #00b4d8;
  box-shadow: 0 0 0 4px rgba(0, 180, 216, 0.12);
}

.kpi-orange .kpi-dot {
  background: #f0a020;
  box-shadow: 0 0 0 4px rgba(240, 160, 32, 0.12);
}

.kpi-red .kpi-dot {
  background: #d03050;
  box-shadow: 0 0 0 4px rgba(208, 48, 80, 0.12);
}

.kpi-purple .kpi-dot {
  background: #8a2be2;
  box-shadow: 0 0 0 4px rgba(138, 43, 226, 0.12);
}

.kpi-grey .kpi-dot {
  background: #909399;
  box-shadow: 0 0 0 4px rgba(144, 147, 153, 0.12);
}

.monitor-chart {
  width: 100%;
  height: 180px;
  display: block;
}

.line-cpu,
.line-mem {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.line-cpu {
  stroke: #2080f0;
}

.line-mem {
  stroke: #18a058;
}

.monitor-legend {
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: var(--text-3);
}

.legend-cpu::before,
.legend-mem::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  margin-right: 4px;
}

.legend-cpu::before {
  background: #2080f0;
}

.legend-mem::before {
  background: #18a058;
}

.profile-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.profile-name {
  font-weight: 600;
}

.profile-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.profile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border: 1px solid var(--border, #efeff5);
  border-radius: 4px;
  overflow: hidden;
}

.profile-cell {
  display: grid;
  grid-template-columns: 82px minmax(0, 1fr);
  align-items: start;
  border-bottom: 1px solid var(--border, #efeff5);
}

.profile-cell:nth-child(odd) {
  border-right: 1px solid var(--border, #efeff5);
}

.profile-cell:nth-last-child(-n + 2) {
  border-bottom: none;
}

.profile-label {
  padding: 7px 10px;
  background: var(--bg-fill, #fafafc);
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.5;
}

.profile-value {
  min-width: 0;
  padding: 7px 10px;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.links {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.link {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.35;
  text-decoration: none;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}

.link:hover {
  color: var(--text-1);
  border-color: var(--n-primary-color, #2080f0);
  background: var(--bg-fill, #fafafc);
}

.link-icon {
  flex: 0 0 auto;
  font-size: 16px;
}

.link-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .links,
  .profile-grid {
    grid-template-columns: 1fr;
  }

  .profile-cell {
    border-right: none;
  }

  .profile-cell:nth-last-child(2) {
    border-bottom: 1px solid var(--border, #efeff5);
  }
}

.loginlog {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.loginlog h4 {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--text-3);
}

.loginlog ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.loginlog li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 0;
  font-size: 13px;
  border-bottom: 1px dashed var(--border);
}

.loginlog .muted {
  color: var(--text-3);
}

.text {
  margin: 0;
  font-size: 13px;
}

.empty {
  padding: 32px 0;
}

.diagnose-output {
  max-height: 56vh;
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-fill);
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
  white-space: normal;
}

.diagnose-output :deep(pre) {
  overflow: auto;
  padding: 8px;
  background: var(--bg-body);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.hidden-widgets {
  margin-bottom: 16px;
}
.hidden-title {
  margin-bottom: 8px;
  color: var(--text-secondary, #666);
  font-size: 13px;
}
.hidden-tag {
  cursor: pointer;
}
.widget-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
</style>


