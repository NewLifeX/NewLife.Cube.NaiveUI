<template>
  <div class="dynamic-page">
    <UserNav />
    <n-spin v-if="initializing" class="page-loading" size="large" :description="t('common.pageLoading')" />

    <!-- 元数据不可用：友好降级，避免白屏（H-07） -->
    <n-card v-else-if="metaError" class="unsupported-card">
      <n-result status="warning" :title="t('status.unsupportedTitle')" :description="metaError">
        <template #footer>
          <n-space justify="center">
            <n-button type="primary" @click="router.back()">{{ t('common.backPrev') }}</n-button>
            <n-button @click="copyAddress">{{ t('status.copyAddress') }}</n-button>
            <n-button quaternary @click="router.push('/home')">{{ t('common.backHome') }}</n-button>
          </n-space>
        </template>
      </n-result>
      <n-alert type="info" :bordered="false" class="unsupported-tip">
        {{ t('status.unsupportedDesc') }}
        <span class="inline-code">{{ typePath }}</span>
      </n-alert>
    </n-card>

    <template v-else>
      <!-- 配置页：ConfigController，无列表，仅字段表单 -->
      <n-card v-if="configMode" :title="configTitle" class="config-card">
        <n-alert v-if="configError" type="error" class="page-alert" :bordered="false">{{ configError }}</n-alert>
        <n-spin :show="configLoading">
          <n-form :model="configData" label-placement="top">
            <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
              <n-gi v-for="field in configFields" :key="field.name" :span="isWideField(field) ? 2 : 1">
                <n-form-item
                  :label="field.displayName || field.name"
                  :required="isRequired(field)"
                  :validation-status="formErrors[field.name] ? 'error' : undefined"
                  :feedback="formErrors[field.name]"
                >
                  <FieldInput
                    :field="field"
                    :value="configData[formKeyOf(field, configData)]"
                    :disabled="!canEdit || field.readOnly === true"
                    :upload-type="typePath"
                    @update:value="(v: any) => (configData[formKeyOf(field, configData)] = v)"
                  />
                  <div v-if="field.description && field.description !== (field.displayName || field.name)" class="field-description">
                    {{ field.description }}
                  </div>
                </n-form-item>
              </n-gi>
            </n-grid>
          </n-form>
          <n-space v-if="canEdit">
            <n-button type="primary" :loading="configSaving" @click="saveConfig">{{ t('common.save') }}</n-button>
            <n-button :loading="configLoading" @click="requestResetConfig">{{ t('common.reset') }}</n-button>
          </n-space>
          <n-alert v-else type="info" :bordered="false">{{ t('common.noEditPermission') }}</n-alert>
        </n-spin>
      </n-card>

      <!-- 自定义页面（M3：meta.ui.view 注册的渲染器，C-13） -->
      <component :is="pageRenderer" v-else-if="pageRenderer" :page="typePath" :props="state.ui?.props ?? {}" />

      <template v-else>
        <!-- 列表页头（C-01）：左侧当前菜单名，右侧菜单备注；空值不占位 -->
        <div v-if="listHeader.title || listHeader.remark" class="page-head list-page-head">
          <div v-if="listHeader.title" class="list-page-title-wrap">
            <h2 class="page-title list-page-title">{{ listHeader.title }}</h2>
          </div>
          <div v-if="listHeader.remark" class="list-page-remark-wrap">
            <span class="list-page-remark" :title="listHeader.remark">{{ listHeader.remark }}</span>
          </div>
        </div>

        <!-- 搜索区 -->
        <SearchBar
          v-if="showSearch && searchFields.length"
          :model="searchForm"
          :fields="searchFields"
          :loading="loading"
          :storage-key="typePath"
          @search="handleSearch"
          @reset="handleReset"
        />

        <n-alert v-if="dataError" type="error" class="page-alert" :bordered="false">
          <div class="page-alert-row">
            <span>{{ dataError }}</span>
            <n-button size="tiny" :loading="loading" @click="refresh">{{ t('common.retry') }}</n-button>
          </div>
        </n-alert>

        <!-- 图表视图 -->
        <n-card v-if="viewMode === 'chart'" class="chart-card">
          <div v-if="chartList.length" class="chart-list">
            <div
              v-for="(_, idx) in chartList"
              :key="idx"
              :ref="(el: any) => setChartRef(el as HTMLElement, idx)"
              class="chart-item"
            />
          </div>
          <n-empty v-else :description="t('list.noChart')" />
          <!-- 地图数据加载失败时给出占位说明，避免地图区域一片空白像渲染出错 -->
          <div v-if="mapError" class="chart-map-error" data-testid="chart-map-error">{{ t('listChart.mapFailed') }}</div>
        </n-card>

        <!-- 工具栏（C-05）：按权限位显隐，无权限按钮不渲染 -->
        <div class="toolbar">
          <n-space wrap>
            <n-button v-if="showAdd" type="primary" @click="openAdd">
              <template #icon>
                <n-icon><AddOutline /></n-icon>
              </template>
              {{ t('common.add') }}
            </n-button>
            <n-button
              v-if="showDelete && selectable"
              type="error"
              :disabled="!selectedKeys.length"
              @click="handleBatchDelete"
            >
              <template #icon>
                <n-icon><TrashOutline /></n-icon>
              </template>
              {{ t('list.batchDelete') }}
            </n-button>
            <n-tooltip v-if="showDelete && !isReadOnly" :disabled="activeSearchCount > 0">
              <template #trigger>
                <n-button type="error" tertiary :disabled="activeSearchCount === 0" @click="openDeleteAll">
                  <template #icon>
                    <n-icon><TrashOutline /></n-icon>
                  </template>
                  {{ t('list.deleteAll') }}
                </n-button>
              </template>
              {{ t('list.deleteAllNoConditions') }}
            </n-tooltip>
            <n-button @click="refresh">
              <template #icon>
                <n-icon><RefreshOutline /></n-icon>
              </template>
              {{ t('common.refresh') }}
            </n-button>
          <n-radio-group v-model:value="viewMode" size="small" class="list-view-switch">
            <n-radio-button value="table">{{ t('list.viewTable') }}</n-radio-button>
            <!-- 图表入口只在 /charts 有数据时出现（SPA-30r），避免每个列表多一个空入口 -->
            <n-radio-button v-if="hasCharts" value="chart">{{ t('list.viewChart') }}</n-radio-button>
          </n-radio-group>
          <ColumnSetting
              v-if="allListFields.length"
              v-model="columnPrefs"
              :fields="allListFields"
              @change="onColumnPrefsChange"
            />
            <n-dropdown v-if="state.canDevelop" trigger="click" :options="developOptions" @select="handleDevelop">
              <n-button type="warning">
                <template #icon>
                  <n-icon><ConstructOutline /></n-icon>
                </template>
                {{ t('list.advanced') }}
              </n-button>
            </n-dropdown>
          </n-space>

          <n-space wrap>
            <n-button
              v-for="item in customToolbar"
              :key="item.name"
              :type="toolbarButtonType(item)"
              :disabled="item.requiresSelection && !selectedKeys.length"
              @click="runToolbarItem(item)"
            >
              {{ item.displayName || item.name }}
            </n-button>
            <n-dropdown v-if="showExport" trigger="click" :options="exportOptions" @select="(key: string) => handleExport(key)">
              <n-button>
                <template #icon>
                  <n-icon><DownloadOutline /></n-icon>
                </template>
                {{ t('common.export') }}
              </n-button>
            </n-dropdown>
            <n-button v-if="showImport" @click="chooseImport">
              <template #icon>
                <n-icon><CloudUploadOutline /></n-icon>
              </template>
              {{ t('common.import') }}
            </n-button>
            <input ref="importInput" type="file" class="hidden-input" accept=".xlsx,.xls,.csv,.json,.zip" @change="onImportFile" />
            <input ref="actionInput" type="file" class="hidden-input" @change="onActionFile" />
          </n-space>
        </div>

        <!-- 批量条（C-10）：选中后出现，展示数量与主键，并提供批量启用/停用与自定义批量操作 -->
        <n-alert v-if="selectedKeys.length" class="batch-bar" type="info" :bordered="false">
          <div class="batch-inner">
            <n-tag type="success" size="small" :bordered="false">{{ t('common.selected', selectedKeys.length) }}</n-tag>
            <span class="caption muted">{{ t('list.selectedKeys', selectedKeysText) }}</span>
            <n-space v-if="canBatchEnable" :size="4">
              <n-button size="tiny" :loading="batchEnableLoading" @click="batchSetEnable(true)">{{ t('list.batchEnable') }}</n-button>
              <n-button size="tiny" :loading="batchEnableLoading" @click="batchSetEnable(false)">{{ t('list.batchDisable') }}</n-button>
            </n-space>
            <n-space v-if="batchToolbar.length" :size="4">
              <n-button v-for="item in batchToolbar" :key="item.name" size="tiny" @click="runToolbarItem(item)">
                {{ item.displayName || item.name }}
              </n-button>
            </n-space>
            <span class="batch-spacer" />
            <n-button v-if="showDelete" size="tiny" type="error" @click="handleBatchDelete">{{ t('list.batchDelete') }}</n-button>
            <n-button size="tiny" text @click="selectedKeys = []">{{ t('list.cancelSelection') }}</n-button>
          </div>
        </n-alert>

        <!-- 数据表格（C-03）：行底色 / 彩色文字 / 虚拟列 / 横向滚动 / 固定操作列 -->
        <n-data-table
          v-show="viewMode === 'table'"
          size="small"
          :columns="columns"
          :data="tableData"
          :loading="loading"
          :row-key="rowKey"
          :checked-row-keys="selectedKeys"
          :pagination="treeField ? false : paginationObject"
          :scroll-x="tableScrollX"
          :indent="16"
          :remote="true"
          :summary="showFooter && summarySource ? summaryRow : undefined"
          summary-placement="bottom"
          :style="columnWidthVars"
          @update:checked-row-keys="onSelect"
          @update:sorter="onSorterChange"
          @update:page="onPageChange"
          @update:page-size="onPageSizeChange"
          :row-props="rowProps"
        >
          <template #empty>
            <n-empty :description="t('common.noData')">
              <template #extra>
                <n-button size="small" :loading="loading" @click="refresh">{{ t('common.retry') }}</n-button>
              </template>
            </n-empty>
          </template>
        </n-data-table>
      </template>
    </template>

    <!-- 新增 / 编辑弹窗 -->
    <n-modal
      v-model:show="formVisible"
      preset="card"
      class="cube-form-modal"
      :title="isEdit ? t('common.edit') : t('common.add')"
      style="width: min(1040px, 92vw)"
      :mask-closable="false"
      :close-on-esc="false"
      :closable="false"
      :trap-focus="false"
    >
      <n-alert v-if="formError" type="error" class="page-alert" :bordered="false">{{ formError }}</n-alert>
      <n-form :model="formData" label-placement="top">
        <template v-for="group in formGroups" :key="group.key">
          <n-divider v-if="groups.length > 1" title-placement="left">{{ group.category }}</n-divider>
          <div class="form-grid">
            <n-form-item
              v-for="field in group.fields"
              :key="field.name"
              class="form-grid-item"
              :class="{ wide: isWideField(field) }"
              :label="field.displayName || field.name"
              :required="isRequired(field)"
              :validation-status="formErrors[field.name] ? 'error' : undefined"
              :feedback="formErrors[field.name]"
            >
              <FieldInput
                :field="field"
                :value="formData[formKeyOf(field, formData)]"
                :disabled="field.readOnly === true"
                :upload-type="typePath"
                :record-id="isEdit ? formRecordId : undefined"
                :parent-value="parentValueOf(field)"
                @update:value="(v: any) => (formData[formKeyOf(field, formData)] = v)"
              />
              <div v-if="field.description && field.description !== (field.displayName || field.name)" class="field-description">{{ field.description }}</div>
            </n-form-item>
          </div>
        </template>
      </n-form>
      <template #footer>
        <div class="form-footer">
          <span class="required-hint">{{ t('common.requiredHint') }}</span>
          <n-space justify="end">
            <n-button @click="requestCloseForm">{{ t('common.cancel') }}</n-button>
            <n-button type="primary" :loading="formLoading" @click="submitForm">
              {{ isEdit ? t('common.save') : t('common.add') }}
            </n-button>
          </n-space>
        </div>
      </template>
    </n-modal>

    <!-- 详情弹窗 -->
    <n-modal v-model:show="detailVisible" preset="card" :title="t('common.detail')" style="width: 720px; max-width: 96vw">
      <template v-for="group in detailGroups" :key="group.key">
        <n-divider v-if="detailGroups.length > 1" title-placement="left">{{ group.category }}</n-divider>
        <n-descriptions :column="1" bordered size="small">
          <n-descriptions-item v-for="field in group.fields" :key="field.name" :label="field.displayName || field.name">
            <a v-if="detailLink(field)" :href="detailLink(field)!.href" :target="detailLink(field)!.target">
              {{ detailLink(field)!.text }}
            </a>
            <pre v-else-if="isJsonField(field)" class="detail-json">{{ formatJsonText(rawFieldValue(detailData, field)) }}</pre>
            <span v-else class="detail-value">{{ formatFieldValue(field, rawFieldValue(detailData, field)) || '-' }}</span>
          </n-descriptions-item>
        </n-descriptions>
      </template>
      <template #footer>
        <n-space justify="end">
          <n-button @click="detailVisible = false">{{ t('common.close') }}</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 删除全部（C-08）：展示查询条件与预计行数，输入确认文本 -->
    <n-modal v-model:show="deleteAllVisible" preset="card" :title="t('list.deleteAllTitle')" style="width: 560px; max-width: 96vw">
      <n-space vertical :size="12">
        <n-alert type="error" :bordered="false">{{ t('list.deleteAllConfirm') }}</n-alert>
        <div class="condition-box">
          <div class="caption muted">{{ t('list.conditions') }}</div>
          <div v-for="line in deleteAllConditions" :key="line" class="mono condition-line">{{ line }}</div>
        </div>
        <div class="caption muted">{{ t('list.rows', pagination.total) }}</div>
        <n-input v-model:value="deleteAllText" :placeholder="t('list.deleteAllPlaceholder')" clearable />
        <div class="caption muted">{{ t('list.deleteAllHint') }}</div>
      </n-space>
      <template #footer>
        <n-space justify="end">
          <n-button @click="deleteAllVisible = false">{{ t('common.cancel') }}</n-button>
          <n-button
            type="error"
            :disabled="deleteAllText.trim() !== deleteAllKeyword"
            :loading="deleteAllLoading"
            @click="confirmDeleteAll"
          >
            {{ t('list.deleteAll') }}
          </n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 导入结果（C-07）：汇总 + 失败明细 + 失败行 CSV -->
    <ImportResultDialog
      v-model:show="importResultVisible"
      :ok="importResult.ok"
      :message="importResult.message"
      :report="importResult.report"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, h, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, type VNode, type VNodeChild } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import {
  NButton,
  NIcon,
  NPopconfirm,
  NRadioButton,
  NRadioGroup,
  NSpace,
  NSwitch,
  NTag,
  useDialog,
  useMessage,
  type DataTableColumns,
  type DataTableRowKey,
  type DialogReactive,
  type PaginationProps,
} from 'naive-ui';

/** 统计行结构（与 naive DataTable summary 的 SummaryRowData 对齐） */
type SummaryRowData = Record<string, { value?: VNodeChild; colSpan?: number; rowSpan?: number }>;
import {
  AddOutline,
  ConstructOutline,
  DownloadOutline,
  RefreshOutline,
  TrashOutline,
  CloudUploadOutline,
} from '@vicons/ionicons5';
import {
  ApiError,
  EXPORT_FORMATS,
  normalizeChartList,
  PageLogic,
  resolveColumnAlign,
  resolveColumnWidth,
  resolveModelKey,
  shouldDisposeCharts,
  toggleListView,
  type DataField,
  type PageState,
  type ToolbarItem,
} from '@newlifex/cube';
import { use, registerMap } from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import { BarChart, LineChart, PieChart, ScatterChart, MapChart, EffectScatterChart, BoxplotChart, CandlestickChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { hasChartData, initialMapZoom, isChinaMapRegistered, isMapChart, mapProvinceNames, normalizeMapOption, setChinaMapRegistered, staticBaseUrl, withMapGeo, chinaMapAssetUrl, rebuildChartInstances, type ChartOptionLike } from '@/utils/chart';
import { CHINA_MAP_NAME } from '@/utils/chinaMap';
import { columnCellStyle, maxWidthStyle, resolveColumnWidthRange, shouldEllipsisColumn, type ColumnWidthRange } from '@/utils/columnWidth';
import { columnPurpose, auditResultOf, auditColumnWidth } from '@/utils/auditLayout';
import type { SearchField } from '@/utils/mapSearch';
import * as echarts from 'echarts';
import cubeApi from '@/api';
import { useUserStore } from '@/stores/user';
import ColumnSetting from '@/components/ColumnSetting.vue';
import FieldInput from '@/components/FieldInput.vue';
import ImportResultDialog from '@/components/ImportResultDialog.vue';
import SearchBar from '@/components/SearchBar.vue';
import UserNav from '@/components/UserNav.vue';
import { registerAiFillTarget } from '@/utils/aiFormBridge';
import { resetAiPageContext, setAiPageContext } from '@/utils/aiContext';
import {
  formatFieldValue,
  formatJsonText,
  isColorField,
  isFileField,
  isIconField,
  isImageField,
  isJsonField,
  rawFieldValue,
  resolveFieldLink,
} from '@/utils/format';
import {
  applyQueryDefaults,
  buildSubmitData,
  formatFieldErrors,
  isFieldRequired,
  isFieldVisible,
  initializeAddForm,
  normalizeFieldValue,
  validateFields,
} from '@/utils/form';
import { resolveIconComponent } from '@/utils/icons';
import { findModelKey, readRowId } from '@/utils/modelField';
import { resolveListPageHeader } from '@/utils/menu';
import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '@/utils/prefs';
import {
  buildSearchParams,
  summarizeSearch,
} from '@/utils/search';
import { resolveCellClass, resolveRowClass, virtualHeader } from '@/utils/rowStyle';
import { buildLocalStat } from '@/utils/stat';
import { getPageRenderer, resolveCellRenderer, resolveToolbarRenderer } from '@/utils/renderers';
import { buildTreeRows, detectTreeField } from '@/utils/tree';
import { readApiEnvelope, readImportReport, type ImportReport } from '@/utils/importReport';
import { isTenantMemberPath, mergeTenantScope, parseTenantId } from '@/utils/tenantScope';
import { applyUserContextSearch, buildUserContextSearch, isUserContextAllowed } from '@/utils/userNav';
import { t } from '@/utils/i18n';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const message = useMessage();
const dialog = useDialog();
// 固定实体路由（如 /admin/model → /Cube/ModelTable）通过 meta.entityType 指定
const typePath = computed(() => (route.meta.entityType as string | undefined) || '/' + ((route.params.type as string[]) || []).join('/'));

/** 租户关系页：只允许使用入口路由 tenantId，禁止搜索字段里的 TenantId 变体参与请求 */
const isTenantMemberPage = computed(() => isTenantMemberPath(typePath.value));

// 入口租户范围（如 /Admin/TenantUser?tenantId=5）：只在成员页透传，访问控制仍由服务端完成
const routeTenantId = computed(() =>
  isTenantMemberPage.value ? parseTenantId((route.query as Record<string, unknown>).tenantId) : null,
);

/** 页面级预设参数：路由 meta.params（菜单/跳转方传入），新增表单预填时作为兜底 */
const pagePresetParams = computed<Record<string, unknown> | null>(
  () => (route.meta.params as Record<string, unknown> | undefined) ?? null,
);

/** 操作作用域：启动时绑定路由与租户，确认/异步回调执行前必须仍处于同一作用域 */
interface OperationScope {
  key: string;
  version: number;
}

let activeDialog: DialogReactive | null = null;
let scopeVersion = 0;

/** 字段名按忽略大小写比较（列表字段名与行键名可能大小写不同） */
function sameFieldName(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

function currentScopeKey(): string {
  // 只有路由路径与入口租户会影响列表数据；hash 等纯展示变化不能使在途请求永久失效
  return `${route.path}|tenant:${routeTenantId.value ?? ''}`;
}

function captureScope(): OperationScope {
  return { key: currentScopeKey(), version: scopeVersion };
}

function isScopeCurrent(scope: OperationScope): boolean {
  return scope.version === scopeVersion && scope.key === currentScopeKey();
}

/** 打开作用域内确认框；切换租户时统一销毁，避免旧确认落到新租户 */
function showScopedDialog(options: Parameters<typeof dialog.warning>[0]): DialogReactive {
  activeDialog?.destroy();
  const instance = dialog.warning(options);
  activeDialog = instance;
  return instance;
}

// 列表页头（C-01）：左侧当前菜单名，右侧 MenuTree 的菜单备注
const listHeader = computed(() => resolveListPageHeader(userStore.menus ?? [], [typePath.value, route.path]));

// ── 页面状态（PageLogic 驱动） ──
const state = reactive<PageState>({
  listFields: [],
  searchFields: [],
  addFields: [],
  editFields: [],
  detailFields: [],
  pkField: 'id',
  tableData: [],
  statData: null,
  pagination: { pageIndex: 1, pageSize: 20, totalCount: 0 },
  chartList: [],
  cards: [],
  charts: [],
  loading: false,
  formLoading: false,
  pageSetting: null,
  entity: null,
  toolbar: [],
  ui: {},
  preset: null,
  canAdd: true,
  canEdit: true,
  canDelete: true,
  canExport: true,
  canImport: true,
  canDevelop: false,
});

const logic = new PageLogic({
  api: cubeApi,
  update: (partial) => Object.assign(state, partial),
  menuPermissions: () => userStore.getMenuPermission(typePath.value),
  userPermission: () => userStore.userInfo?.permission,
  isSystemAdmin: () => !!userStore.userInfo?.isSystemAdmin,
});

// ── 元数据 ──
const initializing = ref(true);
const metaError = ref('');
const allListFields = ref<DataField[]>([]);
const columnPrefs = ref<ColumnPrefs>({ hidden: [], order: [] });
const treeField = ref<string | undefined>();
const statData = ref<Record<string, unknown> | null>(null);

// ── 配置页 ──
const configMode = ref(false);
const configFields = ref<DataField[]>([]);
const configTitle = ref('');
const configData = reactive<Record<string, unknown>>({});
const configLoading = ref(false);
const configSaving = ref(false);
const configError = ref('');
let configSnapshot = '';

// ── 删除全部（C-08）──
const deleteAllVisible = ref(false);
const deleteAllText = ref('');
const deleteAllLoading = ref(false);
const deleteAllConditions = ref<string[]>([]);
let deleteAllScope: OperationScope | null = null;
let deleteAllQuery: Record<string, unknown> = {};

// ── 表格 ──
const tableData = ref<Record<string, unknown>[]>([]);
const loading = ref(false);
const dataError = ref('');
const selectedKeys = ref<DataTableRowKey[]>([]);
const batchEnableLoading = ref(false);
/** 行内启停中的行主键：同一行请求未完成前不响应重复点击 */
const togglingKeys = ref<Set<string | number>>(new Set());
const pagination = reactive({
  current: 1,
  pageSize: 20,
  total: 0,
});
const paginationObject = computed<PaginationProps>(() => ({
  page: pagination.current,
  pageSize: pagination.pageSize,
  itemCount: pagination.total,
  showSizePicker: true,
  pageSizes: [10, 20, 50, 100],
  showQuickJumper: true,
  prefix: () => t('common.total', pagination.total),
}));
const viewMode = ref<'table' | 'chart'>('table');

// ── 搜索 ──
const searchForm = reactive<Record<string, unknown>>({});
const searchFields = computed(() => state.searchFields.map((item) => item.field));
const showSearch = computed(() => state.pageSetting?.enableNavbar !== false);

/** 大小写不敏感的 TenantId 变体 */
function isTenantFilterKey(key: string): boolean {
  return key.toLowerCase() === 'tenantid';
}

/** 分页/排序不属于业务筛选 */
function isNonBusinessFilterKey(key: string): boolean {
  return ['pageindex', 'pagesize', 'page', 'pageno', 'sort', 'desc', 'order', 'orderby'].includes(key.toLowerCase());
}

/** 剔除租户字段；仅租户关系页生效，其它实体页保留原有 TenantId 筛选 */
function stripTenantFilters(params: Record<string, unknown>): Record<string, unknown> {
  if (!isTenantMemberPage.value) return params;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!isTenantFilterKey(key)) cleaned[key] = value;
  }
  return cleaned;
}

/** 仅业务筛选（租户成员页排除租户参数；分页/排序始终排除） */
function businessSearchParams(): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  const excludeTenant = isTenantMemberPage.value;
  for (const [key, value] of Object.entries(buildSearchParams(searchFields.value, searchForm))) {
    if ((excludeTenant && isTenantFilterKey(key)) || isNonBusinessFilterKey(key)) continue;
    cleaned[key] = value;
  }
  return cleaned;
}

const activeSearchCount = computed(() => Object.keys(businessSearchParams()).length);

/** 租户关系页没有有效入口 tenantId 时，不允许执行删除等危险操作 */
function hasTenantScopeForDangerous(): boolean {
  return !isTenantMemberPage.value || routeTenantId.value !== null;
}

/** 删除全部等危险操作至少需要一个独立业务筛选；分页/排序不计，租户参数仅在成员页排除 */
function hasBusinessFilter(params: Record<string, unknown>): boolean {
  const excludeTenant = isTenantMemberPage.value;
  return Object.keys(params).some(
    (key) => !(excludeTenant && isTenantFilterKey(key)) && !isNonBusinessFilterKey(key),
  );
}
const deleteAllKeyword = computed(() => t('list.deleteAllPlaceholder'));

// ── 表单 ──
const formVisible = ref(false);
const isEdit = ref(false);
const formLoading = ref(false);
const formError = ref('');
const formData = reactive<Record<string, unknown>>({});
const formErrors = reactive<Record<string, string>>({});
const formRecordId = ref<string | number | undefined>();
let formSnapshot = '';
const formDirty = computed(() => formVisible.value && JSON.stringify(formData) !== formSnapshot);
const configDirty = computed(() => configMode.value && JSON.stringify(configData) !== configSnapshot);
let allowLeave = false;
let detailSeq = 0;

function snapshotForm() {
  formSnapshot = JSON.stringify(formData);
}

/** 关闭表单前确认未保存修改（D-04） */
function requestCloseForm() {
  if (!formDirty.value) {
    formVisible.value = false;
    return;
  }
  const scope = captureScope();
  showScopedDialog({
    title: t('list.unsavedTitle'),
    content: t('list.unsavedMessage'),
    positiveText: t('list.leave'),
    negativeText: t('list.stay'),
    onPositiveClick: () => {
      if (!isScopeCurrent(scope)) return false;
      formVisible.value = false;
      formSnapshot = '';
      return true;
    },
  });
}

/** 配置页重置前确认未保存修改 */
function requestResetConfig() {
  if (!configDirty.value) {
    void loadConfigData();
    return;
  }
  const scope = captureScope();
  showScopedDialog({
    title: t('list.unsavedTitle'),
    content: t('list.unsavedMessage'),
    positiveText: t('common.reset'),
    negativeText: t('list.stay'),
    onPositiveClick: () => {
      if (!isScopeCurrent(scope)) return false;
      void loadConfigData();
      return true;
    },
  });
}

const formFields = computed(() => {
  const mappings = isEdit.value ? state.editFields : state.addFields;
  const fields = mappings.map((item) => item.field);
  return fields.length ? fields : [...state.addFields, ...state.editFields].map((item) => item.field);
});

/** 按 Category 分组：未分类字段归入默认组并置首，默认组键为空串，避免与同名分类合并 */
function groupByCategory(fields: DataField[], filter?: (field: DataField) => boolean) {
  const map = new Map<string, DataField[]>([['', []]]);
  for (const field of fields) {
    if (filter && !filter(field)) continue;
    const key = field.category?.trim() || '';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(field);
  }
  if (!map.get('')!.length) map.delete('');
  return Array.from(map.entries()).map(([key, groupFields]) => ({ key, category: key || t('common.basicInfo'), fields: groupFields }));
}

const groups = computed(() => groupByCategory(formFields.value, (field) => isFieldVisible(field, formData)));

const formGroups = computed(() => groups.value);

// ── 详情 ──
const detailVisible = ref(false);
const detailData = reactive<Record<string, unknown>>({});
const detailFields = computed(() => {
  const fields = state.detailFields.map((item) => item.field);
  return fields.length ? fields : allListFields.value;
});
const detailGroups = computed(() => groupByCategory(detailFields.value));

// ── 图表 ──
const chartList = ref<unknown[]>([]);
const chartInstances = ref<any[]>([]);
let chartTimer: ReturnType<typeof setTimeout> | null = null;
/** 地图 GeoJSON 是否加载失败（失败时给出占位说明，避免地图区域一片空白） */
const mapError = ref(false);
/** 图表数据是否可用：挂载时探测 `/charts`，无数据不显示图表入口（SPA-30r） */
const hasCharts = ref(false);

/** 后端 `charts` 用到的图型都要注册，否则对应图表渲染成空白（MVC 用完整包，这里按需注册） */
use([
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  VisualMapComponent,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  MapChart,
  EffectScatterChart,
  BoxplotChart,
  CandlestickChart,
  CanvasRenderer,
]);

/** 离线地图 GeoJSON：随仓库发布的静态资产，绝不请求在线地图服务 */
async function ensureChinaMap(): Promise<boolean> {
  if (isChinaMapRegistered()) return true;
  try {
    const res = await fetch(chinaMapAssetUrl(staticBaseUrl()), { credentials: 'same-origin' });
    if (!res.ok) throw new Error(String(res.status));
    const geo = await res.json();
    registerMap(CHINA_MAP_NAME, geo);
    setChinaMapRegistered(true);
    mapError.value = false;
    // 就绪后重绘：只清实例、保留 chartList，bar/pie 与 map 都会重新 setOption
    await rebuildChartInstances(
      () => {
        for (const instance of chartInstances.value) instance?.dispose();
        chartInstances.value = [];
      },
      () => nextTick(),
    );
    // 清空实例后，模板中的图表容器仍在；按现有数据重建（含地图）
    rebuildCharts();
    return true;
  } catch {
    mapError.value = true;
    message.warning(t('listChart.mapFailed'));
    return false;
  }
}

/**
 * 单个图表 option：地图系列先归一省份名，再在数据点较少时设置初始缩放。
 *
 * 后端下发的 option 本身就是 ECharts 配置（部分包装在 `{ option }` 里），两条路径都兼容。
 *
 * @param item 后端图表项
 * @returns 可直接 setOption 的配置
 */
function prepareChartOption(item: unknown): ChartOptionLike {
  const option = normalizeMapOption(item);
  if (!isMapChart(item)) return option;
  // 后端只给 map 系列 + visualMap，城市散点需要 geo 组件才定位；这里补齐离线地图绑定
  const withGeo = withMapGeo(option, CHINA_MAP_NAME);
  const series = Array.isArray(withGeo.series) ? withGeo.series : [];
  // 地图系列允许通过 `zoom` 控制初始视角；数据点少时放大，避免几个省份缩成小点
  const zoom = initialMapZoom(mapProvinceNames(item).length);
  return {
    ...withGeo,
    series: series.map((one) => {
      const entry = one as Record<string, unknown>;
      if (entry?.type === 'map') return { ...entry, zoom };
      if (entry?.type === 'scatter' && entry.coordinateSystem === 'geo' && entry.geoIndex === undefined) {
        return { ...entry, geoIndex: 0 };
      }
      return one;
    }),
  };
}

/** 图表容器与实例的对应关系，供重绘时重建 */
const chartEls = ref<Record<number, HTMLElement>>({});

/**
 * 按现有 `chartList` 重建全部图表实例。
 *
 * 只重建实例、不清 `chartList`：非地图图表已渲染过，清空数据源会让同一弹窗里的
 * bar/pie 一起消失（地图注册完成后只能看到地图）。这里逐个对已有容器重新 `setOption`。
 */
function rebuildCharts() {
  for (const instance of chartInstances.value) instance?.dispose();
  chartInstances.value = [];
  for (const [key, el] of Object.entries(chartEls.value)) {
    const idx = Number(key);
    if (!el || !chartList.value[idx]) continue;
    const instance = markRaw(echarts.init(el)) as EChartsType;
    instance.setOption(prepareChartOption(chartList.value[idx]) as any);
    chartInstances.value[idx] = instance;
  }
}

/** M3 自定义页：后端 ui.view 命中已注册渲染器时整页替换列表（C-13） */
const pageRenderer = computed(() => getPageRenderer(String(state.ui?.view ?? '') || null));

// ── 权限 / 工具栏可见性 ──
const isReadOnly = computed(() => state.pageSetting?.isReadOnly === true);
const canAdd = computed(() => state.canAdd && !isReadOnly.value);
const canEdit = computed(() => state.canEdit && !isReadOnly.value);
const showAdd = computed(() => canAdd.value && state.pageSetting?.enableAdd !== false);
const showEdit = computed(() => canEdit.value);
const showDelete = computed(() => state.canDelete && !isReadOnly.value);
const showExport = computed(() => state.canExport && state.pageSetting?.enableToolbar !== false);
const showImport = computed(() => state.canImport && state.pageSetting?.enableToolbar !== false);
const showFooter = computed(() => state.pageSetting?.enableFooter !== false);
const selectable = computed(() => state.pageSetting?.enableSelect !== false);
const allToolbar = computed(() => state.toolbar ?? []);
const customToolbar = computed(() => allToolbar.value);
const batchToolbar = computed(() =>
  allToolbar.value.filter((item) => (item.include ?? []).some((name) => name.toLowerCase() === 'keys')),
);
const selectedKeysText = computed(() => selectedKeys.value.slice(0, 10).join('、') + (selectedKeys.value.length > 10 ? '…' : ''));
/** 列表含布尔 Enable 字段时提供批量启用/停用 */
const enableField = computed(() =>
  allListFields.value.find((field) => ['enable', 'enabled', 'isenabled'].includes((field.name ?? '').toLowerCase())),
);
/** 仅 Boolean Enable 字段支持批量启停（后端 EnableSelect/DisableSelect 只认 Enable） */
const enableBooleanField = computed(() => {
  const field = enableField.value;
  if (!field) return undefined;
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'boolean' || type === 'bool' ? field : undefined;
});
const canBatchEnable = computed(() => !!enableBooleanField.value && canEdit.value);

/** 行内启用/停用只改 Enable 字段：命中 Boolean Enable 时该列渲染开关 */
const enableToggleName = computed(() => enableBooleanField.value?.name ?? '');
const exportFormats = EXPORT_FORMATS;
const exportOptions = computed(() => exportFormats.map((format) => ({ label: format.label, key: format.key })));
const developOptions = [
  { label: t('list.backup'), key: 'Backup' },
  { label: t('list.backupExport'), key: 'BackupAndExport' },
  { label: t('list.restore'), key: 'Restore' },
  { label: t('list.clearTable'), key: 'Clear' },
];

/** 字段在模型里的读写键：映射字段落到关联键，并兼容 camelCase/PascalCase */
function formKeyOf(field: DataField, model: Record<string, unknown>): string {
  return resolveModelKey(field, model);
}

/** 宽字段（长文本、富文本、JSON 等）占满整行 */
function isWideField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  const widget = field.typeName ?? '';
  return (
    ['textarea', 'html', 'markdown', 'json', 'richtext', 'code'].includes(itemType) ||
    (widget === 'String' && (field.length ?? 0) >= 300)
  );
}

function isRequired(field: DataField): boolean {
  return isFieldRequired(field, formData);
}

function parentValueOf(field: DataField): unknown {
  if (!field.parentField) return undefined;
  const key = resolveModelKey({ name: field.parentField }, formData);
  return formData[key] ?? formData[field.parentField];
}

function installColumnPrefs(scope?: OperationScope) {
  columnPrefs.value = loadColumnPrefs(typePath.value);
  allListFields.value = state.listFields.map((item) => item.field);
  treeField.value = (state.pageSetting as { tree?: boolean } | null)?.tree
    ? detectTreeField(allListFields.value, state.pkField)
    : undefined;
  void loadServerColumnPrefs(scope);
}

/** 读取用户级列设置（后端 PageService 按用户保存），本地缓存作为离线兜底 */
async function loadServerColumnPrefs(scope?: OperationScope) {
  try {
    const res = await cubeApi.config.getPageSetting('columns', typePath.value);
    if (scope && !isScopeCurrent(scope)) return;
    const data = res.data as Partial<ColumnPrefs> | null;
    if (!data) return;
    if (!Array.isArray(data.hidden) && !Array.isArray(data.order)) return;
    const prefs: ColumnPrefs = {
      hidden: Array.isArray(data.hidden) ? data.hidden.map(String) : [],
      order: Array.isArray(data.order) ? data.order.map(String) : [],
    };
    if (Array.isArray(data.fixed)) prefs.fixed = data.fixed.map(String);
    if (Array.isArray(data.fixedRight)) prefs.fixedRight = data.fixedRight.map(String);
    columnPrefs.value = prefs;
    saveColumnPrefs(typePath.value, prefs);
  } catch {
    /* 未登录或后端未启用页面配置时回退本地缓存 */
  }
}

const displayFields = computed(() =>
  applyColumnPrefs(allListFields.value, columnPrefs.value).filter((field) => field.visible !== false),
);

/** 后端未返回 stat 时用当前页数据兜底汇总（C-11） */
const summarySource = computed<Record<string, unknown> | null>(
  () => statData.value ?? buildLocalStat(displayFields.value, tableData.value, state.pkField),
);

function onColumnPrefsChange(prefs: ColumnPrefs) {
  columnPrefs.value = prefs;
  saveColumnPrefs(typePath.value, prefs);
  // 同步到后端用户级页面配置，换浏览器/设备仍保留
  void cubeApi.config.savePageSetting('columns', typePath.value, { ...prefs }).catch(() => undefined);
}

/** 列宽约束（SPA-21s）：后端声明 minWidth/maxWidth 的列按内容自适应，未声明的回退共享包估算 */
function columnRange(field: DataField) {
  return resolveColumnWidthRange(field as SearchField, resolveColumnWidth(field));
}

/** 字段是否带数据字典（字典列按普通枚举展示，不参与审计结论/详情语义） */
function hasDict(field: DataField): boolean {
  return !!field.dataSource && Object.keys(field.dataSource).length > 0;
}

/**
 * 给单元格套上「列上限」容器（SPA-21s）。
 *
 * NaiveUI 的 `maxWidth` 只写进 `<col>` 元素，`<col>` 不产生实际盒模型，因此不会截断内容；
 * 上限必须由单元格自身样式生效。这里把上限写成 CSS 自定义属性
 * （`--cube-col-max-{key}`，由表格容器统一注入）供样式读取，长文本到上限后省略并以 `title` 悬浮看全文。
 * 未声明上限的列原样返回，不改变既有渲染。
 *
 * @param field 字段元数据
 * @param node 原单元格内容
 * @param row 行数据（用于悬浮全文）
 * @returns 套上限容器后的内容
 */
function withCellWidth(field: DataField, node: VNodeChild, row: Record<string, unknown>): VNodeChild {
  const range = columnRange(field);
  if (!range.ranged || range.maxWidth === undefined) return node;
  const text = formatFieldValue(field, rawFieldValue(row, field));
  // 单元格外层由 CSS 施加宽上限；内层保留原渲染节点（标签/链接/开关不受影响）
  return h(
    'div',
    { class: 'cell-clamp', style: columnCellStyle(field.name), title: text || undefined },
    node === null || node === undefined ? text : [node as VNode],
  );
}

/** 字段是否为布尔类型 */
function isBooleanType(field: DataField): boolean {
  const type = (field.typeName ?? '').trim().toLowerCase();
  return type === 'boolean' || type === 'bool';
}

/**
 * 审计页列宽（SPA-66r）。
 *
 * 结论列窄而醒目、详情列最宽；后端已声明区间的列不覆盖，尊重服务端配置。
 * 只有看起来像审计日志的页面（布尔结论列或详情列）才补充默认区间，普通列表不受影响。
 */
const auditColumns = computed(() => {
  const widths = new Map<string, { minWidth: number; maxWidth: number }>();
  const fields = displayFields.value;
  const hasAuditShape = fields.some((field) => {
    const purpose = columnPurpose(field.name, field.typeName, hasDict(field));
    return (purpose.isResult && isBooleanType(field)) || purpose.isDetail;
  });
  if (!hasAuditShape) return widths;
  for (const field of fields) {
    const meta = field as SearchField;
    const declared = meta.minWidth !== undefined || meta.maxWidth !== undefined;
    // 结论列只给布尔结论补默认宽度，业务状态列保持原样
    const purpose = columnPurpose(field.name, field.typeName, hasDict(field));
    const width = purpose.isResult && !isBooleanType(field) ? undefined : auditColumnWidth(field.name, field.typeName, declared);
    if (width) widths.set(field.name.toLowerCase(), width);
  }
  return widths;
});

// ── 表格列 ──
const columns = computed<DataTableColumns<Record<string, unknown>>>(() => {
  const list: DataTableColumns<Record<string, unknown>> = displayFields.value.map((field) => {
    const label = field.header || field.displayName || field.name;
    // 列宽：后端声明 minWidth/maxWidth 的列按内容自适应（SPA-21s），未声明的沿用共享包规则
    const range = columnRange(field);
    const purpose = columnPurpose(field.name, field.typeName, hasDict(field));
    const audit = auditColumns.value.get(field.name.toLowerCase());
    const minWidth = audit ? audit.minWidth : range.minWidth;
    const maxWidth = audit ? audit.maxWidth : range.maxWidth;
    return {
      title: virtualHeader(field, label, t('list.virtual')),
      key: field.name,
      width: audit ? undefined : range.width,
      minWidth,
      maxWidth,
      align: resolveColumnAlign(field),
      // 声明上限的列超过上限后省略，悬浮提示看全文；未声明的列保持原省略行为
      ellipsis: { tooltip: true },
      sorter: field.virtual !== true,
      fixed: field.fixed,
      className: [
        field.virtual ? 'cell-virtual' : '',
        !field.virtual && sameFieldName(field.name, enableToggleName.value) ? 'cell-enable' : '',
        // 审计页：结论列加粗醒目（SPA-66r）
        purpose.isResult ? 'cell-audit-result' : '',
      ]
        .filter(Boolean)
        .join(' ') || undefined,
      render: (row: Record<string, unknown>) => withCellWidth(field, cellRender(field, row), row),
    };
  });
  if (selectable.value) list.unshift({ type: 'selection' });
  list.push({
    title: t('common.actions'),
    key: 'operations',
    width: 190,
    align: 'left',
    fixed: 'right',
    render: (row: Record<string, unknown>) => renderActions(row),
  });
  return list;
});

/** 单元格宽度上限：只在声明区间的列上输出，作为 CSS 变量供 `.cell-clamp` 读取 */
const columnWidthVars = computed(() => {
  const ranges: Record<string, ColumnWidthRange> = {};
  for (const field of displayFields.value) ranges[field.name] = columnRange(field);
  return maxWidthStyle(ranges);
});

/**
 * 表格最小总宽：定宽列取宽度，区间列取最小宽度，其余按 140 估算。
 *
 * 声明 `minWidth` 的列（SPA-21s）必须计入，否则文字较多的列会被压到无法阅读。
 */
const tableScrollX = computed(() =>
  columns.value.reduce((sum, col) => {
    if (typeof col.width === 'number') return sum + col.width;
    if (typeof col.minWidth === 'number') return sum + col.minWidth;
    return sum + 140;
  }, 0),
);

const rowKeyName = computed(() => {
  const first = tableData.value[0];
  if (!first) return 'id';
  return findModelKey(first, 'Id') ?? state.pkField.charAt(0).toLowerCase() + state.pkField.slice(1);
});

// NaiveUI 的 row-key 只接受函数；按行实际返回的 Id 键名取主键
const rowKey = (row: Record<string, unknown>) => (row[rowKeyName.value] as string | number) ?? '';

/** 读取行主键：优先 Id，其次当前页识别到的主键键名 */
function rowIdOf(row: Record<string, unknown>): string | number | undefined {
  const id = readRowId(row);
  if (id != null) return id;
  const value = row[rowKeyName.value];
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

// ── 行内启用/停用 ──
/** 只提交主键与 Enable，不整行回写：避免旧行数据覆盖其它字段 */
async function toggleRowEnable(row: Record<string, unknown>, next: boolean) {
  const field = enableBooleanField.value;
  const id = rowIdOf(row);
  if (!field || id == null || !canEdit.value || !hasTenantScopeForDangerous()) return;
  if (togglingKeys.value.has(id)) return;

  const record: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    if (key.toLowerCase() === 'id') record[key] = row[key];
  }
  record[field.name] = next;

  const scope = captureScope();
  togglingKeys.value.add(id);
  try {
    await cubeApi.page.update(typePath.value, record, id);
    if (!isScopeCurrent(scope)) return;
    message.success(t('common.success'));
    await loadData();
  } catch (ex) {
    if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    togglingKeys.value.delete(id);
  }
}

// ── 单元格渲染（C-03 / C-13）──
function cellRender(field: DataField, record: Record<string, unknown>) {
  const value = rawFieldValue(record, field);
  const semantic = resolveCellClass(field, record);

  // 审计结论列优先于自定义渲染器/链接：成功失败必须一眼可辨（SPA-66r）。
  // 只认布尔结论列，且跳过带自定义渲染器的字段，避免误伤业务状态列。
  const purpose = columnPurpose(field.name, field.typeName, hasDict(field));
  if (purpose.isResult && isBooleanType(field) && !field.view) {
    const result = auditResultOf(value);
    if (result !== 'unknown') {
      const success = result === 'success';
      return h(
        'span',
        { class: ['audit-result-badge', success ? 'audit-result-badge--success' : 'audit-result-badge--fail'] },
        [
          h('span', { class: 'audit-result-badge__icon', 'aria-hidden': 'true' }, success ? '✓' : '✕'),
          h('span', t(success ? 'list.logResultSuccess' : 'list.logResultFailed')),
        ],
      );
    }
  }

  // 自定义渲染器（字段 view 或 preset renderer）
  const renderer = resolveCellRenderer(field.view);
  if (renderer) {
    const rendered = renderer({ field, record, value });
    if (rendered !== null && rendered !== undefined && rendered !== '') return rendered;
  }

  const link = resolveFieldLink(field, record);
  if (link) {
    if (field.dataAction) {
      return h(
        'a',
        {
          class: ['cell-link', semantic],
          href: link.href,
          onClick: (event: Event) => {
            event.preventDefault();
            void runDataAction(field, record);
          },
        },
        link.text || link.href,
      );
    }
    return h(
      'a',
      {
        class: ['cell-link', semantic],
        href: link.href,
        target: link.target,
        rel: link.target === '_blank' ? 'noopener noreferrer' : undefined,
      },
      link.text || link.href,
    );
  }

  if (isImageField(field) && value) {
    return h('img', {
      class: 'cell-image',
      src: String(value),
      alt: '',
      style: { maxWidth: '28px', maxHeight: '28px', width: '28px', height: '28px', objectFit: 'cover', borderRadius: '50%' },
    });
  }
  if (isFileField(field) && value) {
    return h('a', { class: ['cell-link', semantic], href: String(value), target: '_blank', rel: 'noopener noreferrer' }, t('common.download'));
  }
  if (isColorField(field) && value) {
    return h('span', { class: 'cell-color-wrap' }, [
      h('span', { class: 'cell-color', style: { background: String(value) } }),
      h('span', String(value)),
    ]);
  }
  if (isIconField(field) && value) {
    const icon = resolveIconComponent(String(value));
    return h('span', { class: 'cell-icon' }, [icon ? h(NIcon, { component: icon }) : null, h('span', String(value))]);
  }
  const text = formatFieldValue(field, value);
  if (field.dataSource && Object.keys(field.dataSource).length > 0 && text) {
    return h('span', { class: ['cell-dict', semantic] }, text);
  }
  if (field.typeName === 'Boolean' || field.typeName === 'bool') {
    const truthy = value === true || value === 'true' || value === 1 || value === '1';
    // 行内启用/停用：只有 Enable 列可点，其余布尔列仍用标签展示；无修改权限时只读
    if (!field.virtual && sameFieldName(field.name, enableToggleName.value)) {
      const rowId = rowIdOf(record);
      return h(NSwitch, {
        size: 'small',
        value: truthy,
        loading: rowId != null && togglingKeys.value.has(rowId),
        disabled: !canEdit.value,
        onUpdateValue: (next: boolean) => void toggleRowEnable(record, next),
      });
    }
    return h(NTag, { size: 'small', bordered: false, type: truthy ? 'success' : 'default' }, { default: () => text || t('common.no') });
  }
  // Cron 字段：列表里按等宽字体展示，方便核对段数
  if ((field.itemType ?? '').trim().toLowerCase() === 'cron' && text) {
    return h('code', { class: ['cell-mono', semantic] }, text);
  }
  // 详情列给足宽度并允许悬浮看全文（列本身已 ellipsis）
  if (columnPurpose(field.name, field.typeName, hasDict(field)).isDetail && text) {
    return h('span', { class: ['cell-detail', semantic], title: text }, text);
  }
  return h('span', { class: semantic }, text);
}

function renderActions(row: Record<string, unknown>) {
  const actions = [
    h(
      NButton,
      { text: true, size: 'tiny', type: 'primary', onClick: () => void openDetail(row) },
      { default: () => t('common.detail') },
    ),
  ];
  if (showEdit.value) {
    actions.push(
      h(
        NButton,
        { text: true, size: 'tiny', onClick: () => openEdit(row) },
        { default: () => t('common.edit') },
      ),
    );
  }
  if (showDelete.value && !isDeletedRow(row)) {
    actions.push(
      h(
        NPopconfirm,
        { positiveText: t('common.delete'), negativeText: t('common.cancel'), onPositiveClick: () => void handleDelete(row) },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny', type: 'error' }, { default: () => t('common.delete') }),
          default: () => t('list.confirmDelete'),
        },
      ),
    );
  }
  if (isDeletedRow(row)) {
    actions.push(
      h(
        NPopconfirm,
        { positiveText: t('common.recover'), negativeText: t('common.cancel'), onPositiveClick: () => void handleRestore(row) },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny' }, { default: () => t('common.recover') }),
          default: () => t('list.confirmRecover'),
        },
      ),
    );
  }
  return h(NSpace, { size: 2 }, { default: () => actions });
}

// ── 数据加载 ──
let metaSeq = 0;

async function loadMeta(refresh = false) {
  const seq = ++metaSeq;
  const scope = captureScope();
  const isStale = () => seq !== metaSeq || !isScopeCurrent(scope);

  initializing.value = true;
  metaError.value = '';
  configMode.value = false;
  try {
    const page = await cubeApi.page.getPage(typePath.value, { refresh });
    if (isStale()) return;
    const meta = (page.data ?? {}) as Record<string, any>;
    const rawAdd = meta.addForm ?? meta.fields?.form?.addForm;
    const rawEdit = meta.editForm ?? meta.fields?.form?.editForm;
    const isConfig = !Array.isArray(meta.list) && !!(rawEdit?.length || rawAdd?.length);

    if (isConfig) {
      configMode.value = true;
      configFields.value = rawEdit?.length ? rawEdit : rawAdd ?? [];
      configTitle.value = meta.entity?.displayName || meta.entity?.name || t('admin.sysConfig');
      // 配置页没有 pageSetting，用菜单权限位判断是否可编辑（无任何权限配置时默认允许）
      const perms = userStore.getMenuPermission(typePath.value);
      const isSystem = !!userStore.userInfo?.isSystemAdmin;
      state.canEdit = isSystem || Object.keys(perms).length === 0 || '4' in perms;
      setAiPageContext({ page: 'form', mode: 'edit', id: 0, query: {} });
      await loadConfigData();
      if (isStale()) return;
      return;
    }
    if (!Array.isArray(meta.list)) {
      metaError.value = t('list.metaIncomplete');
      return;
    }

    // 权限位依赖用户信息（isSystemAdmin / permission），先确保已加载，避免首次进入页面时按钮被误隐藏
    if (!userStore.userInfo) {
      try {
        await userStore.fetchUserInfo();
      } catch {
        /* 未登录时由路由守卫处理 */
      }
      if (isStale()) return;
    }

    await logic.loadFields(typePath.value);
    if (isStale()) return;
    // 用户上下文关联列表：把 URL 的 userId / channel 带入初始搜索条件（刷新后也保持过滤）
    applyUserContextQuery();
    installColumnPrefs(scope);
    await loadChartData(scope);
    if (isStale()) return;
    await loadData();
  } catch (ex) {
    if (isStale()) return;
    metaError.value = ex instanceof Error ? t('list.metaLoadFailed', ex.message) : t('list.metaLoadFailedHint');
  } finally {
    if (!isStale()) initializing.value = false;
  }
}

let loadSeq = 0;

async function loadData() {
  const seq = ++loadSeq;
  const scope = captureScope();
  loading.value = true;
  dataError.value = '';
  selectedKeys.value = [];
  try {
    // 树形列表必须一次取足节点，否则分页会裁掉父节点导致树不完整
    logic.setPagination(
      treeField.value ? 1 : pagination.current,
      treeField.value ? Math.max(1000, pagination.pageSize) : pagination.pageSize,
    );
    await logic.loadData(typePath.value, currentQuery());
    // 同一路由切换 tenantId 时，旧租户请求可能晚到；只允许最后一次请求更新界面
    if (seq !== loadSeq || !isScopeCurrent(scope)) return;
    tableData.value = treeField.value
      ? buildTreeRows(state.tableData, state.pkField, treeField.value)
      : [...state.tableData];
    statData.value = (state.statData as Record<string, unknown> | null) ?? null;
    pagination.total = state.pagination.totalCount;
  } catch (ex: any) {
    if (seq !== loadSeq || !isScopeCurrent(scope)) return;
    tableData.value = [];
    statData.value = null;
    const status = ex?.response?.status;
    const envelope = readApiEnvelope(ex?.response) ?? readApiEnvelope(ex);
    dataError.value = status === 403 ? t('common.noPermission') : envelope?.message || ex?.message || t('common.dataLoadFailed');
  } finally {
    if (seq === loadSeq && isScopeCurrent(scope)) {
      loading.value = false;
      // 查询条件随数据刷新同步给 AI 助手，发送对话时编码为后端 _query
      setAiPageContext({ query: currentQuery() });
    }
  }
}

/**
 * 加载图表数据。
 *
 * 挂载时调用一次探测 `{prefix}/charts`：无数据时 `hasCharts=false`，工具栏不显示图表按钮，
 * 避免每个列表都多一个点了才告诉你「暂无图表」的空入口（SPA-30r）。
 *
 * @param scope 操作作用域（路由切换后丢弃旧结果）
 */
async function loadChartData(scope?: OperationScope) {
  try {
    const charts = await logic.loadChart(typePath.value);
    if (scope && !isScopeCurrent(scope)) return;
    chartList.value = normalizeChartList(charts);
    hasCharts.value = hasChartData(chartList.value);
    // 有地图图表时提前注册 GeoJSON：注册完成后重绘，保证同弹窗内 bar/pie/map 都能出现
    if (hasCharts.value && chartList.value.some((item) => isMapChart(item))) void ensureChinaMap();
  } catch {
    if (!scope || isScopeCurrent(scope)) {
      chartList.value = [];
      hasCharts.value = false;
    }
  }
}

// ── 配置页 ──
async function loadConfigData() {
  configLoading.value = true;
  configError.value = '';
  try {
    const res = await cubeApi.page.getList(typePath.value, {});
    const data = (res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : {}) as Record<string, unknown>;
    Object.keys(configData).forEach((key) => delete configData[key]);
    Object.keys(formErrors).forEach((key) => delete formErrors[key]);
    for (const field of configFields.value) {
      const sourceKey = resolveModelKey(field, data);
      if (sourceKey in data) configData[formKeyOf(field, configData)] = data[sourceKey];
    }
    configSnapshot = JSON.stringify(configData);
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : t('list.configLoadFailed');
  } finally {
    configLoading.value = false;
  }
}

async function saveConfig() {
  configError.value = '';
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  const errors = validateFields(configFields.value, configData);
  if (errors.length) {
    for (const item of errors) formErrors[item.field] = item.message;
    configError.value = formatFieldErrors(errors);
    message.warning(configError.value);
    return;
  }
  configSaving.value = true;
  try {
    // 配置页保存同样按映射键提交
    const data: Record<string, unknown> = {};
    for (const field of configFields.value) {
      const key = formKeyOf(field, configData);
      if (key in configData) data[field.mapField || field.name] = normalizeFieldValue(field, configData[key]);
    }
    await cubeApi.client.put(typePath.value, data);
    message.success(t('admin.configSaved'));
    await loadConfigData();
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) formErrors[item.field] = item.message;
      configError.value = ex.message || t('common.failed');
    } else {
      configError.value = ex instanceof Error ? ex.message : t('common.failed');
    }
  } finally {
    configSaving.value = false;
  }
}

// ── 搜索 / 分页 / 排序 ──
function handleSearch() {
  pagination.current = 1;
  void loadData();
}

function handleReset() {
  Object.keys(searchForm).forEach((key) => delete searchForm[key]);
  pagination.current = 1;
  void loadData();
}

function onPageChange(page: number) {
  pagination.current = page;
  void loadData();
}

function onPageSizeChange(size: number) {
  pagination.pageSize = size;
  pagination.current = 1;
  void loadData();
}

function onSorterChange(sorter: { columnKey?: string | number; order?: 'ascend' | 'descend' | false } | null) {
  if (!sorter || !sorter.columnKey || !sorter.order) {
    // 取消排序：必须清掉上一次提交的 sort/desc，否则列表与导出仍按旧排序执行
    const hadSort = searchForm.sort !== undefined || searchForm.desc !== undefined;
    delete (searchForm as Record<string, unknown>).sort;
    delete (searchForm as Record<string, unknown>).desc;
    if (hadSort) {
      pagination.current = 1;
      void loadData();
    }
    return;
  }
  // 服务端排序：sort 字段 + desc 标志
  (searchForm as Record<string, unknown>).sort = String(sorter.columnKey);
  (searchForm as Record<string, unknown>).desc = sorter.order === 'descend';
  pagination.current = 1;
  void loadData();
}

function refresh() {
  void loadData();
}

function toggleView() {
  viewMode.value = toggleListView(viewMode.value);
}

watch(viewMode, (mode) => {
  if (!shouldDisposeCharts(mode)) return;
  for (const instance of chartInstances.value) instance?.dispose();
  chartInstances.value = [];
});

function setChartRef(el: HTMLElement | null, idx: number) {
  if (!el) return;
  // 记录容器，地图注册完成后按同一批容器重建，避免清空数据源导致非地图图表消失
  chartEls.value[idx] = el;
  if (chartTimer) clearTimeout(chartTimer);
  chartTimer = setTimeout(() => {
    // 同一位置已有实例时先释放，避免重复 init 造成「只显示最后一张」
    if (chartInstances.value[idx]) chartInstances.value[idx].dispose();
    const instance = markRaw(echarts.init(el)) as EChartsType;
    instance.setOption(prepareChartOption(chartList.value[idx]) as any);
    chartInstances.value[idx] = instance;
    chartTimer = null;
  }, 0);
}

function onChartResize() {
  for (const instance of chartInstances.value) instance?.resize();
}

// ── 选择 ──
function onSelect(keys: DataTableRowKey[]) {
  selectedKeys.value = keys;
}

// ── 新增 / 编辑 ──
function clearForm() {
  Object.keys(formData).forEach((key) => delete formData[key]);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  formError.value = '';
  formRecordId.value = undefined;
}

/** 字段是否带数据字典（字典列按普通枚举展示，不参与审计结论/详情语义） */

function toFormValue(field: DataField, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  const type = (field.typeName ?? '').toLowerCase();
  if (type === 'datetime' || type === 'datetimeoffset') return formatDateTimeValue(value, true);
  if (type === 'date') return formatDateTimeValue(value, false);
  return value;
}

function formatDateTimeValue(value: unknown, withTime: boolean): string {
  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (!match) return text;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  return withTime ? `${date} ${match[4] ?? '00'}:${match[5] ?? '00'}:${match[6] ?? '00'}` : date;
}

function openAdd() {
  isEdit.value = false;
  clearForm();
  initializeAddForm(formFields.value, formData);
  // 新增表单支持查询参数预填（SPA-63r）：入口链接带 ?tenantId= 时自动带入关联键。
  // preset 默认值在字段模型里已有值时不会被覆盖。
  applyQueryDefaults(
    formFields.value,
    formData,
    route.query as Record<string, unknown>,
    pagePresetParams.value,
    state.preset as Record<string, unknown> | null,
  );
  formVisible.value = true;
  snapshotForm();
  setAiPageContext({ page: 'form', mode: 'add', id: 0, query: currentQuery() });
}

async function openEdit(row: Record<string, unknown>) {
  const scope = captureScope();
  const seq = ++detailSeq;
  isEdit.value = true;
  clearForm();
  const id = readRowId(row);
  formRecordId.value = id;
  // 列表投影可能不包含全部表单字段（如列表未展示的必填扩展字段），优先读取实体详情补全，
  // 否则编辑弹窗会因缺少必填项而无法保存。
  let source = row;
  if (id != null) {
    try {
      const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
      // 详情返回前已切换路由/租户时作废旧回填，且不能再打开旧编辑弹窗
      if (seq !== detailSeq || !isScopeCurrent(scope)) return;
      if (detail && typeof detail === 'object') source = { ...row, ...detail };
    } catch {
      if (seq !== detailSeq || !isScopeCurrent(scope)) return;
      // 详情接口失败时退回行数据
    }
  }
  if (seq !== detailSeq || !isScopeCurrent(scope)) return;
  for (const field of formFields.value) {
    const sourceKey = resolveModelKey(field, source);
    const value = field.mapField ? source[sourceKey] ?? source[field.name] : source[sourceKey];
    if (value !== undefined) formData[formKeyOf(field, formData)] = toFormValue(field, value);
  }
  if (id != null) {
    const pkKey = resolveModelKey({ name: state.pkField }, formData);
    formData[pkKey] = id;
  }
  formVisible.value = true;
  snapshotForm();
  setAiPageContext({ page: 'form', mode: 'edit', id: id ?? 0, query: currentQuery() });
}

/** AI 填表：只把 fill_form 生成的字段值写入当前已打开的新增/编辑表单 */
function applyAiValues(values: Record<string, unknown>): boolean {
  if (configMode.value) {
    for (const [name, value] of Object.entries(values)) {
      const field = configFields.value.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (field) configData[formKeyOf(field, configData)] = value;
    }
    return true;
  }

  // 列表页或只读详情没有打开的表单，不能替用户擅自新增；返回 false 让 AI 如实提示
  if (!formVisible.value) return false;

  for (const [name, value] of Object.entries(values)) {
    const field = formFields.value.find(
      (item) => item.name.toLowerCase() === name.toLowerCase() || (item.mapField || '').toLowerCase() === name.toLowerCase(),
    );
    if (field) formData[formKeyOf(field, formData)] = toFormValue(field, value);
    else formData[name] = value;
  }
  return true;
}

async function submitForm(): Promise<boolean> {
  if (formLoading.value) return false;
  formError.value = '';
  const errors = validateFields(formFields.value, formData);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  if (errors.length) {
    for (const item of errors) formErrors[item.field] = item.message;
    formError.value = formatFieldErrors(errors);
    message.warning(formError.value);
    return false;
  }

  formLoading.value = true;
  try {
    const data = buildSubmitData(formFields.value, formData, state.pkField, isEdit.value);
    if (isEdit.value) await logic.update_(typePath.value, data);
    else await logic.add(typePath.value, data);
    message.success(isEdit.value ? t('common.editSuccess') : t('common.addSuccess'));
    formVisible.value = false;
    await loadData();
    return true;
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) formErrors[item.field] = item.message;
      formError.value = ex.message || t('common.failed');
    } else {
      formError.value = ex instanceof Error ? ex.message : t('common.failed');
    }
    message.error(formError.value);
    return false;
  } finally {
    formLoading.value = false;
  }
}

// ── 详情 ──
async function openDetail(row: Record<string, unknown>) {
  const scope = captureScope();
  const seq = ++detailSeq;
  Object.keys(detailData).forEach((key) => delete detailData[key]);
  Object.assign(detailData, row);
  detailVisible.value = true;
  const id = readRowId(row);
  setAiPageContext({ page: 'detail', mode: 'edit', id: id ?? 0, query: currentQuery() });
  if (id == null) return;
  try {
    const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
    if (seq !== detailSeq || !isScopeCurrent(scope)) return;
    if (detail && typeof detail === 'object') Object.assign(detailData, detail);
  } catch {
    // 详情接口失败时保留行数据
  }
}

function detailLink(field: DataField) {
  return resolveFieldLink(field, detailData);
}

// ── 删除 / 恢复 ──
const softDeleteField = computed(() =>
  allListFields.value.find((field) => ['deleted', 'isdeleted'].includes((field.name ?? '').toLowerCase()))?.name,
);

function isDeletedRow(row: Record<string, unknown>): boolean {
  const name = softDeleteField.value;
  if (!name) return false;
  const value = rawFieldValue(row, { name } as DataField);
  return value === true || value === 1 || value === '1' || value === 'True' || value === 'true';
}

async function handleDelete(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  if (!isScopeCurrent(scope)) return;
  const type = typePath.value;
  try {
    await logic.remove(type, id);
    if (!isScopeCurrent(scope)) return;
    message.success(t('common.deleteSuccess'));
    await loadData();
  } catch (ex) {
    if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.deleteFailed'));
  }
}

async function handleRestore(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  if (!isScopeCurrent(scope)) return;
  const type = typePath.value;
  try {
    await logic.restore(type, id);
    if (!isScopeCurrent(scope)) return;
    message.success(t('common.recoverSuccess'));
    await loadData();
  } catch (ex) {
    if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.recoverFailed'));
  }
}

function handleBatchDelete() {
  if (!selectedKeys.value.length || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  const type = typePath.value;
  const keys = [...selectedKeys.value] as (string | number)[];
  showScopedDialog({
    title: t('list.batchDelete'),
    content: `${t('common.selected', keys.length)} · ${t('common.confirm')}?`,
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      // 确认框打开后切换租户：作废旧操作，绝不再按新租户执行
      if (!isScopeCurrent(scope)) return false;
      try {
        await logic.deleteSelect(type, keys);
        if (!isScopeCurrent(scope)) return false;
        message.success(t('common.success'));
        selectedKeys.value = [];
        await loadData();
      } catch (ex) {
        if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
      }
      return true;
    },
  });
}

/** 批量启用/停用：走后端共享接口 enableSelect/disableSelect，keys 逗号分隔 */
function batchSetEnable(enable: boolean) {
  const field = enableBooleanField.value;
  const keys = [...selectedKeys.value] as (string | number)[];
  if (!field || !keys.length || !canBatchEnable.value || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  const type = typePath.value;
  showScopedDialog({
    title: enable ? t('list.batchEnable') : t('list.batchDisable'),
    content: enable
      ? t('list.confirmBatchEnable', keys.length)
      : t('list.confirmBatchDisable', keys.length),
    positiveText: t('common.confirm'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      // 确认框打开后切换租户：作废旧操作，绝不再按新租户执行
      if (!isScopeCurrent(scope)) return false;
      batchEnableLoading.value = true;
      try {
        const res = await cubeApi.client.post<unknown>(`${type}/${enable ? 'enableSelect' : 'disableSelect'}`, { keys: keys.join(',') });
        if (!isScopeCurrent(scope)) return false;
        const envelope = readApiEnvelope(res);
        const code = envelope?.code;
        if (code !== undefined && code !== 0 && code !== 200) throw new Error(envelope?.message || t('common.invalidResponse'));
        message.success(envelope?.message || t('common.success'));
        selectedKeys.value = [];
        await loadData();
      } catch (ex) {
        if (isScopeCurrent(scope)) {
          const envelope = readApiEnvelope((ex as { response?: unknown })?.response) ?? readApiEnvelope(ex);
          message.error(envelope?.message || (ex instanceof Error ? ex.message : '') || t('common.failed'));
        }
      } finally {
        if (isScopeCurrent(scope)) batchEnableLoading.value = false;
      }
      return true;
    },
  });
}

// ── 删除全部（C-08）──
function openDeleteAll() {
  if (!hasTenantScopeForDangerous()) {
    message.warning(t('list.deleteAllNoConditions'));
    return;
  }
  const params = currentQuery();
  // 入口 tenantId 是隐式范围，不算用户条件；只有独立业务筛选时才允许“删除全部”
  if (!hasBusinessFilter(params)) {
    message.warning(t('list.deleteAllNoConditions'));
    return;
  }
  deleteAllScope = captureScope();
  deleteAllQuery = params;
  deleteAllConditions.value = summarizeSearch(params);
  deleteAllText.value = '';
  deleteAllVisible.value = true;
}

async function confirmDeleteAll() {
  const scope = deleteAllScope;
  // 确认框打开后路由/租户已变化：关闭并作废，不许改用新租户作用域执行
  if (!scope || !deleteAllVisible.value || !isScopeCurrent(scope) || !hasTenantScopeForDangerous()) {
    deleteAllVisible.value = false;
    deleteAllScope = null;
    return;
  }
  if (!hasBusinessFilter(deleteAllQuery)) {
    deleteAllVisible.value = false;
    deleteAllScope = null;
    message.warning(t('list.deleteAllNoConditions'));
    return;
  }
  if (deleteAllText.value.trim() !== deleteAllKeyword.value) return;
  const params = { ...deleteAllQuery };
  if (!isScopeCurrent(scope) || !hasTenantScopeForDangerous()) return;
  deleteAllLoading.value = true;
  try {
    await logic.deleteAll(typePath.value, params);
    if (!isScopeCurrent(scope)) return;
    message.success(t('common.success'));
    deleteAllVisible.value = false;
    deleteAllScope = null;
    selectedKeys.value = [];
    await loadData();
  } catch (ex) {
    if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
  } finally {
    if (isScopeCurrent(scope)) deleteAllLoading.value = false;
  }
}

// ── 导出 / 导入（C-06 / C-07）──
const EXPORT_EXT: Record<string, string> = { Excel: 'xlsx', Csv: 'csv', Json: 'json', Xml: 'xml', Zip: 'zip' };

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function handleExport(format: string) {
  if (!format) return;
  const scope = captureScope();
  const query = currentQuery();
  try {
    // typePath 带前导斜杠，直接传入会拼出协议相对地址（//Admin/User/export），需去掉前导斜杠
    const url = cubeApi.page.getExportUrl(typePath.value.replace(/^\/+/, ''), format);
    const res = await cubeApi.client.get(url, { params: query, responseType: 'blob' });
    if (!isScopeCurrent(scope)) return;
    const payload = res as unknown as { data?: unknown };
    const blob = res instanceof Blob ? res : payload?.data instanceof Blob ? payload.data : null;
    if (!blob) throw new Error(t('list.exportFailed', format));
    const name = `${(state.entity?.displayName || state.entity?.name || 'export').replace(/[\\/:*?"<>|]/g, '_')}_${new Date()
      .toISOString()
      .slice(0, 10)}.${EXPORT_EXT[format] ?? 'dat'}`;
    saveBlob(blob, name);
    message.success(t('common.success'));
  } catch (ex) {
    message.error(t('list.exportFailed', ex instanceof Error ? ex.message : format));
  }
}

const importInput = ref<HTMLInputElement | null>(null);
const actionInput = ref<HTMLInputElement | null>(null);
const importResultVisible = ref(false);
const importResult = reactive<{ ok: boolean; message: string; report: ImportReport | null }>({
  ok: true,
  message: '',
  report: null,
});

function chooseImport() {
  importInput.value?.click();
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  const type = typePath.value;
  try {
    const res = await logic.importFile(type, file);
    if (!isScopeCurrent(scope)) return;
    const envelope = readApiEnvelope(res);
    importResult.ok = true;
    importResult.message = envelope?.message || res.message || t('list.importSuccess');
    importResult.report = readImportReport(res);
    importResultVisible.value = true;
    await loadData();
  } catch (ex) {
    if (!isScopeCurrent(scope)) return;
    const response = (ex as { response?: unknown })?.response;
    const envelope = readApiEnvelope(response) ?? readApiEnvelope(ex);
    importResult.ok = false;
    importResult.message = envelope?.message || (ex instanceof Error ? ex.message : '') || t('list.importFailed', file.name);
    importResult.report = readImportReport(response);
    importResultVisible.value = true;
  }
}

// ── 自定义工具栏 ──
function toolbarButtonType(item: ToolbarItem): 'primary' | 'default' | 'tertiary' {
  const type = (item.type ?? '').toLowerCase();
  if (type === 'primary') return 'primary';
  if (type === 'outline') return 'tertiary';
  return 'default';
}

/** 用户上下文关联列表：把 URL 的 userId / channel 写入搜索条件，刷新后仍保持过滤。 */
function applyUserContextQuery() {
  if (
    !isUserContextAllowed({
      query: route.query as Record<string, unknown>,
      currentUserId: Number(userStore.userInfo?.id) || 0,
      isSystemAdmin: userStore.userInfo?.isSystemAdmin === true,
    })
  ) {
    return;
  }
  applyUserContextSearch(typePath.value, route.query as Record<string, unknown>, searchFields.value, searchForm);
}

function currentQuery(): Record<string, unknown> {
  // 租户关系页先剔除搜索字段中所有 TenantId 变体，再合并唯一入口 tenantId；
  // 其它实体页不启用路由租户作用域，保留自身 TenantId 筛选与本仓原有 URL 行为。
  const params = stripTenantFilters(buildSearchParams(searchFields.value, searchForm));
  // 排序不是搜索字段，不会被 buildSearchParams 收录；单独追加，确保排序动作真正生效
  if (searchForm.sort) params.sort = searchForm.sort;
  if (searchForm.desc !== undefined) params.desc = searchForm.desc;
  if (!isTenantMemberPage.value) return params;
  return mergeTenantScope(params, route.query as Record<string, unknown>);
}

function withSelectedParams(item: ToolbarItem): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const name of item.include ?? []) {
    if (name.toLowerCase() === 'keys') {
      // 后端约定：keys 为选中行主键的逗号串（MenuController.RefreshName 等）
      params.keys = selectedKeys.value.join(',');
    } else {
      params[name] = (searchForm as Record<string, unknown>)[name] ?? currentQuery()[name];
    }
  }
  return params;
}

function runDataAction(field: DataField, record: Record<string, unknown>) {
  const id = readRowId(record);
  const action = field.dataAction ?? '';
  if (!action || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  const type = typePath.value;
  const params = id == null ? {} : { id };
  return cubeApi.client
    .request({ url: `${type}/${action}`, method: 'POST', params })
    .then(() => {
      if (!isScopeCurrent(scope)) return;
      message.success(t('common.success'));
      return loadData();
    })
    .catch((ex) => {
      if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
    });
}

function runToolbarItem(item: ToolbarItem) {
  if (!hasTenantScopeForDangerous()) {
    message.warning(t('common.failed'));
    return;
  }
  if (item.requiresSelection && !selectedKeys.value.length) {
    message.warning(t('list.selectFirst'));
    return;
  }
  const scope = captureScope();
  const type = typePath.value;
  const query = currentQuery();
  const selected = [...selectedKeys.value] as Array<string | number>;

  if (item.kind === 'custom') {
    const renderer = resolveToolbarRenderer(item.renderer);
    if (!renderer) {
      message.warning(`${t('common.failed')}: ${item.renderer || item.name}`);
      return;
    }
    void renderer({
      item,
      selectedKeys: selected,
      query,
      openUrl: (url, target) => {
        if (isScopeCurrent(scope)) window.open(url, target || item.target || '_blank', 'noopener');
      },
      runAction: async (action, params) => {
        if (!isScopeCurrent(scope)) return;
        try {
          await cubeApi.client.request({ url: `${type}/${action}`, method: 'POST', params });
          if (!isScopeCurrent(scope)) return;
          message.success(t('common.success'));
          await loadData();
        } catch (ex) {
          if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
        }
      },
    });
    return;
  }
  const exec = async () => {
    if (!isScopeCurrent(scope)) return false;
    if (item.kind === 'link') {
      const url = item.url ?? '';
      const append = item.appendQuery ? new URLSearchParams(query as any).toString() : '';
      const target = url + (append ? (url.includes('?') ? '&' : '?') + append : '');
      window.open(target, item.target || '_self');
      return true;
    }
    if (item.kind === 'upload') {
      pendingAction.value = item;
      pendingActionScope = scope;
      actionInput.value?.click();
      return true;
    }
    const params = withSelectedParams(item);
    const method = (item.method || 'GET').toUpperCase();
    try {
      await cubeApi.client.request({
        url: `${type}/${item.action}`,
        method,
        params: method === 'GET' ? params : undefined,
        data: method === 'GET' ? undefined : params,
      });
      if (!isScopeCurrent(scope)) return false;
      message.success(t('common.success'));
      await loadData();
    } catch (ex) {
      if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
    }
    return true;
  };

  if (item.confirm) {
    showScopedDialog({
      title: item.displayName || item.name,
      content: item.confirm,
      positiveText: t('common.confirm'),
      negativeText: t('common.cancel'),
      onPositiveClick: () => {
        if (!isScopeCurrent(scope)) return false;
        return exec();
      },
    });
  } else {
    void exec();
  }
}

const pendingAction = ref<ToolbarItem | null>(null);
let pendingActionScope: OperationScope | null = null;

async function onActionFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const item = pendingAction.value;
  const scope = pendingActionScope;
  pendingAction.value = null;
  pendingActionScope = null;
  if (!file || !item || !scope || !isScopeCurrent(scope) || !hasTenantScopeForDangerous()) return;
  const type = typePath.value;
  const form = new FormData();
  form.append('file', file);
  try {
    await cubeApi.client.request({
      url: `${type}/${item.action}`,
      method: 'POST',
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    if (!isScopeCurrent(scope)) return;
    message.success(t('common.uploaded'));
    await loadData();
  } catch (ex) {
    if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.uploadFailed'));
  }
}

// ── 高级（开发模式 + 系统管理员） ──
function handleDevelop(key: string) {
  const act = String(key ?? '');
  if (!act || !hasTenantScopeForDangerous()) return;
  const scope = captureScope();
  const type = typePath.value;
  const labels: Record<string, string> = {
    Backup: t('list.backup'),
    BackupAndExport: t('list.backupExport'),
    Restore: t('list.restore'),
    Clear: t('list.clearTable'),
  };
  showScopedDialog({
    title: labels[act] ?? act,
    content: act === 'Clear' ? t('list.clearTableConfirm') : t('list.confirmAction', labels[act] ?? act),
    positiveText: t('common.confirm'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      if (!isScopeCurrent(scope)) return false;
      try {
        if (act === 'BackupAndExport') {
          const res = await cubeApi.client.get(`${type}/Develop`, {
            params: { act },
            responseType: 'blob',
          });
          if (!isScopeCurrent(scope)) return false;
          const payload = res as unknown as { data?: unknown };
          const blob = res instanceof Blob ? res : payload?.data instanceof Blob ? payload.data : null;
          if (!blob) throw new Error(t('list.exportFailed', act));
          const entity = (state.entity?.name || type.split('/').filter(Boolean).pop() || 'backup').replace(/[\\/:*?"<>|]/g, '_');
          const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
          saveBlob(blob, `${entity}_${stamp}.gz`);
          message.success(t('common.success'));
          return true;
        }
        const res: any = await cubeApi.client.get(`${type}/Develop`, { params: { act } });
        if (!isScopeCurrent(scope)) return false;
        message.success(res.data?.message || t('common.success'));
        if (act !== 'Backup') await loadData();
      } catch (ex) {
        if (isScopeCurrent(scope)) message.error(ex instanceof Error ? ex.message : t('common.failed'));
      }
      return true;
    },
  });
}

function rowProps(row: Record<string, unknown>) {
  const rowClass = resolveRowClass(row, allListFields.value);
  return {
    class: rowClass || undefined,
    onDblclick: () => {
      if (state.pageSetting?.enableTableDoubleClick === false) return;
      if (canEdit.value) openEdit(row);
      else void openDetail(row);
    },
  };
}

function statValue(field: DataField): string {
  if (!summarySource.value) return '';
  const value = rawFieldValue(summarySource.value, field);
  if (value === null || value === undefined || value === '') return '';
  return formatFieldValue(field, value);
}

/** 统计行（C-11）：与表格同列格式，首列显示“总计” */
function summaryRow(): SummaryRowData {
  const row: SummaryRowData = {};
  const fields = displayFields.value;
  const first = fields[0];
  if (first) row[first.name] = { value: h('span', { class: 'stat-title' }, t('list.statTotal')) };
  for (const field of fields) {
    const text = statValue(field);
    if (!text) continue;
    const align = resolveColumnAlign(field);
    const value = field.name === first?.name ? `${t('list.statTotal')} · ${text}` : text;
    row[field.name] = { value: h('span', { class: align === 'right' ? 'stat-num' : undefined }, value) };
  }
  row.operations = { value: '' };
  return row;
}

// ── AI 助手上下文与填表桥接 ──
let unregisterAiFill: (() => void) | null = null;

// AI 填表目标常驻注册：表单弹窗打开时直接回填；列表页收到时自动打开新增弹窗
watch([formVisible, detailVisible], ([form, detail]) => {
  if (!form && !detail && !configMode.value) setAiPageContext({ page: 'list', mode: 'add', id: 0, query: currentQuery() });
});

// ── 生命周期 ──
/** 路由/租户作用域变化：所有在途请求与已打开的确认/弹窗立即失效 */
function invalidateAsyncScope() {
  scopeVersion++;
  metaSeq++;
  loadSeq++;
  detailSeq++;
  activeDialog?.destroy();
  activeDialog = null;
  deleteAllVisible.value = false;
  deleteAllText.value = '';
  deleteAllLoading.value = false;
  deleteAllScope = null;
  deleteAllQuery = {};
  detailVisible.value = false;
  formVisible.value = false;
  formSnapshot = '';
  importResultVisible.value = false;
  pendingAction.value = null;
  pendingActionScope = null;
  if (actionInput.value) actionInput.value.value = '';
  if (importInput.value) importInput.value.value = '';
  selectedKeys.value = [];
}

watch(
  typePath,
  () => {
    invalidateAsyncScope();
    pagination.current = 1;
    Object.keys(searchForm).forEach((key) => delete searchForm[key]);
    state.listFields = [];
    state.searchFields = [];
    state.addFields = [];
    state.editFields = [];
    state.detailFields = [];
    state.tableData = [];
    allListFields.value = [];
    tableData.value = [];
    statData.value = null;
    chartList.value = [];
    viewMode.value = 'table';
    resetAiPageContext();
    void loadMeta();
  },
);

// 同一用户关联列表仅切换 ?userId / channel 时（例如目标用户从 A 改到 B），重新应用过滤并刷新
watch(
  [
    () => typePath.value,
    () => JSON.stringify(buildUserContextSearch(typePath.value, route.query as Record<string, unknown>)),
  ],
  ([path, nextKey], [oldPath, prevKey]) => {
    if (path !== oldPath || nextKey === prevKey || !state.searchFields.length) return;
    applyUserContextQuery();
    pagination.current = 1;
    void loadData();
  },
);

// 同一路由只切换 tenantId 时也必须中止旧作用域并重新加载新租户，包括首屏 meta/列表仍在途的情况
watch(routeTenantId, (next, prev) => {
  if (next === prev) return;

  invalidateAsyncScope();
  pagination.current = 1;
  pagination.total = 0;
  Object.keys(searchForm).forEach((key) => delete searchForm[key]);
  state.tableData = [];
  state.statData = null;
  tableData.value = [];
  statData.value = null;
  chartList.value = [];
  resetAiPageContext();
  // refresh=true 明确要求新租户重新取元数据，避免沿用旧租户在途/缓存结果
  void loadMeta(true);
});

// ── 未保存确认（D-04）──
function copyAddress() {
  void navigator.clipboard?.writeText(window.location.href);
  message.success(t('common.copied'));
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!formDirty.value && !configDirty.value) return;
  event.preventDefault();
  event.returnValue = '';
}

function onLanguageChanged() {
  void loadMeta(true);
}

onBeforeRouteLeave((to) => {
  if (allowLeave || (!formDirty.value && !configDirty.value)) return true;
  dialog.warning({
    title: t('list.unsavedTitle'),
    content: t('list.unsavedMessage'),
    positiveText: t('list.leave'),
    negativeText: t('list.stay'),
    onPositiveClick: () => {
      allowLeave = true;
      void router.push(to.fullPath);
    },
  });
  return false;
});

onMounted(() => {
  unregisterAiFill = registerAiFillTarget(applyAiValues);
  void loadMeta();
  window.addEventListener('resize', onChartResize);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('cube:language-changed', onLanguageChanged);
});

onBeforeUnmount(() => {
  // 组件卸载后旧页面不得再提交确认或回填；应用级确认框也必须销毁，返回同一地址不能复活
  invalidateAsyncScope();
  unregisterAiFill?.();
  resetAiPageContext();
  window.removeEventListener('resize', onChartResize);
  window.removeEventListener('beforeunload', onBeforeUnload);
  window.removeEventListener('cube:language-changed', onLanguageChanged);
  if (chartTimer) clearTimeout(chartTimer);
  for (const instance of chartInstances.value) instance?.dispose();
});
</script>

<style scoped>
.dynamic-page {
  padding: 0 16px 16px;
}

.list-page-head {
  margin-bottom: 12px;
}

.list-page-title-wrap {
  flex: 1 1 auto;
  min-width: 0;
}

.list-page-title {
  overflow-wrap: anywhere;
}

.list-page-remark-wrap {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 60%;
  padding-top: 4px;
}

.list-page-remark {
  display: block;
  max-width: 100%;
  overflow: hidden;
  font-size: var(--fs-small);
  color: var(--text-3);
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 767px) {
  .list-page-remark-wrap {
    max-width: 100%;
    padding-top: 0;
  }

  .list-page-remark {
    overflow-wrap: anywhere;
    white-space: normal;
  }
}

.page-loading {
  display: block;
  padding: 48px 0;
  text-align: center;
}

.page-alert {
  margin-bottom: 12px;
}

.page-alert-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}

.hidden-input {
  display: none;
}

.chart-card {
  margin-bottom: 16px;
}

/* 图表弹窗/区块内多张图纵向排列，避免同排挤压成半宽 */
.chart-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
}

.chart-item {
  width: 100%;
  height: 360px;
  min-width: 0;
}

.batch-bar {
  margin-bottom: 12px;
}

.batch-inner {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.batch-spacer {
  flex: 1;
}

.condition-box {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-fill);
}

.condition-line {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-2);
}

:deep(.stat-num) {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

:deep(.stat-title) {
  font-weight: 600;
  color: var(--text-2);
}

.unsupported-card {
  margin-top: 16px;
}

.unsupported-tip {
  margin-top: 12px;
}

.stat-title {
  font-weight: 600;
  color: var(--n-text-color-2);
}

.cell-image {
  max-width: 36px;
  max-height: 36px;
  border-radius: 4px;
}

:deep(.cell-image) {
  max-width: 36px;
  max-height: 36px;
  border-radius: 4px;
}

/* 列表密度向设计稿看齐：小号行高、紧致单元格，操作列不换行 */
.dynamic-page :deep(.n-data-table-td) {
  padding: 5px 10px;
}

.dynamic-page :deep(.n-data-table-th) {
  padding: 7px 10px;
}

.toolbar {
  padding: 4px 0 10px;
}

.toolbar :deep(.n-button) {
  font-size: 13px;
}

.dynamic-page :deep(.n-data-table .cell-actions) {
  white-space: nowrap;
}

.dynamic-page :deep(.n-data-table__pagination) {
  overflow-x: auto;
}

.dynamic-page :deep(.n-pagination) {
  flex-wrap: nowrap;
  white-space: nowrap;
}

.cell-color-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.cell-color {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid rgba(128, 128, 128, 0.3);
}

.cell-icon {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cell-link {
  color: var(--n-primary-color, #18a058);
  text-decoration: none;
}

.cell-link:hover {
  text-decoration: underline;
}

/* 字段说明独占整行，避免与输入框并排被挤成竖排文字 */
:deep(.n-form-item-blank) {
  flex-wrap: wrap;
}

.field-description {
  flex-basis: 100%;
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}

.detail-json {
  max-height: 320px;
  overflow: auto;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--n-border-color, #efeff5);
  border-radius: 4px;
  background: var(--n-action-color, #fafafc);
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
