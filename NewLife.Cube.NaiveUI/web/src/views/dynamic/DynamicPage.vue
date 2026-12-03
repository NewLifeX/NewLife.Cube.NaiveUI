<template>
  <div class="dynamic-page">
    <n-spin v-if="initializing" class="page-loading" size="large" description="页面加载中..." />

    <!-- 元数据不可用：友好降级，避免白屏 -->
    <n-result v-else-if="metaError" status="warning" title="页面暂不支持" :description="metaError" />

    <template v-else>
      <!-- 配置页：ConfigController，无列表，仅字段表单 -->
      <n-card v-if="configMode" :title="configTitle" class="config-card">
        <n-alert v-if="configError" type="error" class="page-alert" :bordered="false">{{ configError }}</n-alert>
        <n-spin :show="configLoading">
          <n-form :model="configData" label-placement="top">
            <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
              <n-gi v-for="field in configFields" :key="field.name" :span="isWideField(field) ? 2 : 1">
                <n-form-item :label="field.displayName || field.name">
                  <FieldInput
                    :field="field"
                    :value="configData[formKeyOf(field, configData)]"
                    :disabled="!canEdit"
                    :upload-type="typePath"
                    @update:value="(v: any) => (configData[formKeyOf(field, configData)] = v)"
                  />
                </n-form-item>
              </n-gi>
            </n-grid>
          </n-form>
          <n-space v-if="canEdit">
            <n-button type="primary" :loading="configSaving" @click="saveConfig">保存</n-button>
            <n-button :loading="configLoading" @click="loadConfigData">重置</n-button>
          </n-space>
          <n-alert v-else type="info" :bordered="false">当前账号没有修改权限</n-alert>
        </n-spin>
      </n-card>

      <template v-else>
        <!-- 搜索区 -->
        <SearchBar
          v-if="showSearch && searchFields.length"
          :model="searchForm"
          :fields="searchFields"
          :loading="loading"
          @search="handleSearch"
          @reset="handleReset"
        />

        <n-alert v-if="dataError" type="error" class="page-alert" :bordered="false">{{ dataError }}</n-alert>

        <!-- 图表视图 -->
        <n-card v-if="viewMode === 'chart'" class="chart-card">
          <div v-if="chartList.length">
            <div
              v-for="(_, idx) in chartList"
              :key="idx"
              :ref="(el: any) => setChartRef(el as HTMLElement, idx)"
              class="chart-item"
            />
          </div>
          <n-empty v-else description="暂无图表" />
        </n-card>

        <!-- 工具栏 -->
        <div class="toolbar">
          <n-space wrap>
            <n-button v-if="showAdd" type="primary" @click="openAdd">
              <template #icon>
                <n-icon><AddOutline /></n-icon>
              </template>
              新增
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
              批量删除
            </n-button>
            <n-button @click="refresh">
              <template #icon>
                <n-icon><RefreshOutline /></n-icon>
              </template>
              刷新
            </n-button>
            <n-button @click="toggleView">
              {{ viewMode === 'table' ? '图表' : '表格' }}
            </n-button>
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
                高级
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
                导出
              </n-button>
            </n-dropdown>
            <n-button v-if="showImport" @click="chooseImport">
              <template #icon>
                <n-icon><CloudUploadOutline /></n-icon>
              </template>
              导入
            </n-button>
            <input ref="importInput" type="file" class="hidden-input" @change="onImportFile" />
            <input ref="actionInput" type="file" class="hidden-input" @change="onActionFile" />
          </n-space>
        </div>

        <!-- 数据表格 -->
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
          @update:checked-row-keys="onSelect"
          @update:sorter="onSorterChange"
          @update:page="onPageChange"
          @update:page-size="onPageSizeChange"
          :row-props="rowProps"
        />

        <!-- 统计行 -->
        <div v-if="showFooter && statData" class="stat-row">
          <n-space wrap>
            <span class="stat-title">合计</span>
            <span v-for="field in displayFields" :key="field.name" class="stat-item">
              <template v-if="statValue(field) !== ''">{{ field.displayName || field.name }}：{{ statValue(field) }}</template>
            </span>
          </n-space>
        </div>
      </template>
    </template>

    <!-- 新增 / 编辑弹窗 -->
    <n-modal
      v-model:show="formVisible"
      preset="card"
      :title="isEdit ? '编辑' : '新增'"
      style="width: 760px; max-width: 96vw"
      :mask-closable="false"
    >
      <n-alert v-if="formError" type="error" class="page-alert" :bordered="false">{{ formError }}</n-alert>
      <n-form :model="formData" label-placement="top">
        <template v-for="group in formGroups" :key="group.category">
          <n-divider v-if="groups.length > 1" title-placement="left">{{ group.category }}</n-divider>
          <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
            <n-gi v-for="field in group.fields" :key="field.name" :span="isWideField(field) ? 2 : 1">
              <n-form-item
                :label="field.displayName || field.name"
                :required="isRequired(field)"
                :validation-status="formErrors[field.name] ? 'error' : undefined"
                :feedback="formErrors[field.name]"
              >
                <FieldInput
                  :field="field"
                  :value="formData[formKeyOf(field, formData)]"
                  :upload-type="typePath"
                  :record-id="isEdit ? formRecordId : undefined"
                  :parent-value="parentValueOf(field)"
                  @update:value="(v: any) => (formData[formKeyOf(field, formData)] = v)"
                />
                <div v-if="field.description && field.description !== (field.displayName || field.name)" class="field-description">{{ field.description }}</div>
              </n-form-item>
            </n-gi>
          </n-grid>
        </template>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="formVisible = false">取消</n-button>
          <n-button type="primary" :loading="formLoading" @click="submitForm">{{ isEdit ? '保存' : '新增' }}</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 详情弹窗 -->
    <n-modal v-model:show="detailVisible" preset="card" title="详情" style="width: 720px; max-width: 96vw">
      <n-descriptions :column="1" bordered size="small">
        <n-descriptions-item v-for="field in detailFields" :key="field.name" :label="field.displayName || field.name">
          <a v-if="detailLink(field)" :href="detailLink(field)!.href" :target="detailLink(field)!.target">
            {{ detailLink(field)!.text }}
          </a>
          <span v-else class="detail-value">{{ formatFieldValue(field, rawFieldValue(detailData, field)) || '-' }}</span>
        </n-descriptions-item>
      </n-descriptions>
      <template #footer>
        <n-space justify="end">
          <n-button @click="detailVisible = false">关闭</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, h, markRaw, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  NButton,
  NIcon,
  NPopconfirm,
  NSpace,
  useDialog,
  useMessage,
  type DataTableColumns,
  type DataTableRowKey,
  type PaginationProps,
} from 'naive-ui';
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
import * as echarts from 'echarts';
import cubeApi from '@/api';
import { useUserStore } from '@/stores/user';
import ColumnSetting from '@/components/ColumnSetting.vue';
import FieldInput from '@/components/FieldInput.vue';
import SearchBar from '@/components/SearchBar.vue';
import { registerAiFillTarget } from '@/utils/aiFormBridge';
import { resetAiPageContext, setAiPageContext } from '@/utils/aiContext';
import {
  formatFieldValue,
  isColorField,
  isFileField,
  isIconField,
  isImageField,
  rawFieldValue,
  resolveFieldLink,
} from '@/utils/format';
import {
  buildSubmitData,
  formatFieldErrors,
  isFieldRequired,
  isFieldVisible,
  normalizeFieldValue,
  validateFields,
} from '@/utils/form';
import { resolveIconComponent } from '@/utils/icons';
import { findModelKey, readRowId } from '@/utils/modelField';
import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '@/utils/prefs';
import { buildSearchParams } from '@/utils/search';
import { buildTreeRows, detectTreeField } from '@/utils/tree';

const route = useRoute();
const userStore = useUserStore();
const message = useMessage();
const dialog = useDialog();
const typePath = computed(() => '/' + ((route.params.type as string[]) || []).join('/'));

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

// ── 表格 ──
const tableData = ref<Record<string, unknown>[]>([]);
const loading = ref(false);
const dataError = ref('');
const selectedKeys = ref<DataTableRowKey[]>([]);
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
  prefix: () => `共 ${pagination.total} 条`,
}));
const viewMode = ref<'table' | 'chart'>('table');

// ── 搜索 ──
const searchForm = reactive<Record<string, unknown>>({});
const searchFields = computed(() => state.searchFields.map((item) => item.field));
const showSearch = computed(() => state.pageSetting?.enableNavbar !== false);

// ── 表单 ──
const formVisible = ref(false);
const isEdit = ref(false);
const formLoading = ref(false);
const formError = ref('');
const formData = reactive<Record<string, unknown>>({});
const formErrors = reactive<Record<string, string>>({});
const formRecordId = ref<string | number | undefined>();

const formFields = computed(() => {
  const mappings = isEdit.value ? state.editFields : state.addFields;
  const fields = mappings.map((item) => item.field);
  return fields.length ? fields : [...state.addFields, ...state.editFields].map((item) => item.field);
});

const groups = computed(() => {
  const map = new Map<string, DataField[]>();
  for (const field of formFields.value) {
    if (!isFieldVisible(field, formData)) continue;
    const category = field.category || '基本信息';
    if (!map.has(category)) map.set(category, []);
    map.get(category)!.push(field);
  }
  return Array.from(map.entries()).map(([category, fields]) => ({ category, fields }));
});

const formGroups = computed(() => groups.value);

// ── 详情 ──
const detailVisible = ref(false);
const detailData = reactive<Record<string, unknown>>({});
const detailFields = computed(() => {
  const fields = state.detailFields.map((item) => item.field);
  return fields.length ? fields : allListFields.value;
});

// ── 图表 ──
const chartList = ref<unknown[]>([]);
const chartInstances = ref<any[]>([]);
let chartTimer: ReturnType<typeof setTimeout> | null = null;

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
const customToolbar = computed(() => (state.toolbar ?? []).filter((item) => item.kind !== 'custom'));
const exportFormats = EXPORT_FORMATS;
const exportOptions = computed(() => exportFormats.map((format) => ({ label: format.label, key: format.key })));
const developOptions = [
  { label: '备份数据', key: 'Backup' },
  { label: '备份并导出', key: 'BackupAndExport' },
  { label: '还原备份', key: 'Restore' },
  { label: '清空数据表', key: 'Clear' },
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

function installColumnPrefs() {
  columnPrefs.value = loadColumnPrefs(typePath.value);
  allListFields.value = state.listFields.map((item) => item.field);
  treeField.value = (state.pageSetting as { tree?: boolean } | null)?.tree
    ? detectTreeField(allListFields.value, state.pkField)
    : undefined;
  void loadServerColumnPrefs();
}

/** 读取用户级列设置（后端 PageService 按用户保存），本地缓存作为离线兜底 */
async function loadServerColumnPrefs() {
  try {
    const res = await cubeApi.config.getPageSetting('columns', typePath.value);
    const data = res.data as Partial<ColumnPrefs> | null;
    if (!data) return;
    if (!Array.isArray(data.hidden) && !Array.isArray(data.order)) return;
    const prefs: ColumnPrefs = {
      hidden: Array.isArray(data.hidden) ? data.hidden.map(String) : [],
      order: Array.isArray(data.order) ? data.order.map(String) : [],
    };
    columnPrefs.value = prefs;
    saveColumnPrefs(typePath.value, prefs);
  } catch {
    /* 未登录或后端未启用页面配置时回退本地缓存 */
  }
}

const displayFields = computed(() =>
  applyColumnPrefs(allListFields.value, columnPrefs.value).filter((field) => field.visible !== false),
);

function onColumnPrefsChange(prefs: ColumnPrefs) {
  columnPrefs.value = prefs;
  saveColumnPrefs(typePath.value, prefs);
  // 同步到后端用户级页面配置，换浏览器/设备仍保留
  void cubeApi.config.savePageSetting('columns', typePath.value, { ...prefs }).catch(() => undefined);
}

// ── 表格列 ──
const columns = computed<DataTableColumns<Record<string, unknown>>>(() => {
  const list: DataTableColumns<Record<string, unknown>> = displayFields.value.map((field) => ({
    title: field.header || field.displayName || field.name,
    key: field.name,
    width: resolveColumnWidth(field),
    align: resolveColumnAlign(field),
    ellipsis: { tooltip: true },
    sorter: true,
    fixed: field.fixed as any,
    render: (row: Record<string, unknown>) => cellRender(field, row),
  }));
  if (selectable.value) list.unshift({ type: 'selection' });
  list.push({
    title: '操作',
    key: 'operations',
    width: 180,
    align: 'left',
    render: (row: Record<string, unknown>) => renderActions(row),
  });
  return list;
});

const tableScrollX = computed(() =>
  columns.value.reduce((sum, col) => sum + (typeof col.width === 'number' ? col.width : 140), 0),
);

const rowKeyName = computed(() => {
  const first = tableData.value[0];
  if (!first) return 'id';
  return findModelKey(first, 'Id') ?? state.pkField.charAt(0).toLowerCase() + state.pkField.slice(1);
});

// NaiveUI 的 row-key 只接受函数；按行实际返回的 Id 键名取主键
const rowKey = (row: Record<string, unknown>) => (row[rowKeyName.value] as string | number) ?? '';

// ── 单元格渲染 ──
function cellRender(field: DataField, record: Record<string, unknown>) {
  const value = rawFieldValue(record, field);
  const link = resolveFieldLink(field, record);
  if (link) {
    if (field.dataAction) {
      return h(
        'a',
        {
          class: 'cell-link',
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
      { class: 'cell-link', href: link.href, target: link.target, rel: link.target === '_blank' ? 'noopener noreferrer' : undefined },
      link.text || link.href,
    );
  }

  if (isImageField(field) && value) {
    return h('img', { class: 'cell-image', src: String(value), alt: '' });
  }
  if (isFileField(field) && value) {
    return h('a', { class: 'cell-link', href: String(value), target: '_blank', rel: 'noopener noreferrer' }, '下载');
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
    return h('span', { class: 'cell-dict' }, text);
  }
  return h('span', text);
}

function renderActions(row: Record<string, unknown>) {
  const actions = [
    h(
      NButton,
      { text: true, size: 'tiny', type: 'primary', onClick: () => void openDetail(row) },
      { default: () => '详情' },
    ),
  ];
  if (showEdit.value) {
    actions.push(
      h(
        NButton,
        { text: true, size: 'tiny', onClick: () => openEdit(row) },
        { default: () => '编辑' },
      ),
    );
  }
  if (showDelete.value && !isDeletedRow(row)) {
    actions.push(
      h(
        NPopconfirm,
        { positiveText: '删除', negativeText: '取消', onPositiveClick: () => void handleDelete(row) },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny', type: 'error' }, { default: () => '删除' }),
          default: () => '确认删除该记录？',
        },
      ),
    );
  }
  if (isDeletedRow(row)) {
    actions.push(
      h(
        NPopconfirm,
        { positiveText: '恢复', negativeText: '取消', onPositiveClick: () => void handleRestore(row) },
        {
          trigger: () => h(NButton, { text: true, size: 'tiny' }, { default: () => '恢复' }),
          default: () => '确认恢复该记录？',
        },
      ),
    );
  }
  return h(NSpace, { size: 2 }, { default: () => actions });
}

// ── 数据加载 ──
async function loadMeta() {
  initializing.value = true;
  metaError.value = '';
  configMode.value = false;
  try {
    const page = await cubeApi.page.getPage(typePath.value);
    const meta = (page.data ?? {}) as Record<string, any>;
    const rawAdd = meta.addForm ?? meta.fields?.form?.addForm;
    const rawEdit = meta.editForm ?? meta.fields?.form?.editForm;
    const isConfig = !Array.isArray(meta.list) && !!(rawEdit?.length || rawAdd?.length);

    if (isConfig) {
      configMode.value = true;
      configFields.value = rawEdit?.length ? rawEdit : rawAdd ?? [];
      configTitle.value = meta.entity?.displayName || meta.entity?.name || '系统配置';
      // 配置页没有 pageSetting，用菜单权限位判断是否可编辑（无任何权限配置时默认允许）
      const perms = userStore.getMenuPermission(typePath.value);
      const isSystem = !!userStore.userInfo?.isSystemAdmin;
      state.canEdit = isSystem || Object.keys(perms).length === 0 || '4' in perms;
      setAiPageContext({ page: 'form', mode: 'edit', id: 0, query: {} });
      await loadConfigData();
      return;
    }
    if (!Array.isArray(meta.list)) {
      metaError.value = '页面元数据不完整，当前皮肤暂不支持该页面';
      return;
    }

    // 权限位依赖用户信息（isSystemAdmin / permission），先确保已加载，避免首次进入页面时按钮被误隐藏
    if (!userStore.userInfo) {
      try {
        await userStore.fetchUserInfo();
      } catch {
        /* 未登录时由路由守卫处理 */
      }
    }

    await logic.loadFields(typePath.value);
    installColumnPrefs();
    await loadChartData();
    await loadData();
  } catch (ex) {
    metaError.value = ex instanceof Error ? `页面元数据加载失败：${ex.message}` : '页面元数据加载失败，当前皮肤可能暂不支持该页面';
  } finally {
    initializing.value = false;
  }
}

async function loadData() {
  loading.value = true;
  dataError.value = '';
  selectedKeys.value = [];
  try {
    logic.setPagination(pagination.current, pagination.pageSize);
    await logic.loadData(typePath.value, buildSearchParams(searchFields.value, searchForm));
    tableData.value = treeField.value
      ? buildTreeRows(state.tableData, state.pkField, treeField.value)
      : [...state.tableData];
    statData.value = (state.statData as Record<string, unknown> | null) ?? null;
    pagination.total = state.pagination.totalCount;
  } catch (ex: any) {
    tableData.value = [];
    statData.value = null;
    const status = ex?.response?.status;
    dataError.value = status === 403 ? '没有查看权限' : ex?.message || '数据加载失败';
  } finally {
    loading.value = false;
    // 查询条件随数据刷新同步给 AI 助手，发送对话时编码为后端 _query
    setAiPageContext({ query: currentQuery() });
  }
}

async function loadChartData() {
  try {
    chartList.value = normalizeChartList(await logic.loadChart(typePath.value));
  } catch {
    chartList.value = [];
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
    for (const field of configFields.value) {
      const sourceKey = resolveModelKey(field, data);
      if (sourceKey in data) configData[formKeyOf(field, configData)] = data[sourceKey];
    }
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : '配置加载失败';
  } finally {
    configLoading.value = false;
  }
}

async function saveConfig() {
  configSaving.value = true;
  configError.value = '';
  try {
    // 配置页保存同样按映射键提交
    const data: Record<string, unknown> = {};
    for (const field of configFields.value) {
      const key = formKeyOf(field, configData);
      if (key in configData) data[field.mapField || field.name] = normalizeFieldValue(field, configData[key]);
    }
    await cubeApi.client.put(typePath.value, data);
    message.success('保存成功');
    await loadConfigData();
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : '保存失败';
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
  if (!sorter || !sorter.columnKey || !sorter.order) return;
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
  if (chartTimer) clearTimeout(chartTimer);
  chartTimer = setTimeout(() => {
    if (chartInstances.value[idx]) chartInstances.value[idx].dispose();
    const instance = markRaw(echarts.init(el));
    const option = chartList.value[idx] as { option?: unknown } | undefined;
    instance.setOption((option?.option ?? option ?? {}) as any);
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
  formVisible.value = true;
  setAiPageContext({ page: 'form', mode: 'add', id: 0, query: currentQuery() });
}

function openEdit(row: Record<string, unknown>) {
  isEdit.value = true;
  clearForm();
  const id = readRowId(row);
  formRecordId.value = id;
  for (const field of formFields.value) {
    const sourceKey = resolveModelKey(field, row);
    const value = field.mapField ? row[sourceKey] ?? row[field.name] : row[sourceKey];
    if (value !== undefined) formData[formKeyOf(field, formData)] = toFormValue(field, value);
  }
  if (id != null) {
    const pkKey = resolveModelKey({ name: state.pkField }, formData);
    formData[pkKey] = id;
  }
  formVisible.value = true;
  setAiPageContext({ page: 'form', mode: 'edit', id: id ?? 0, query: currentQuery() });
}

/** AI 填表：把 fill_form 生成的字段值写入当前表单；列表页收到时自动打开新增弹窗 */
function applyAiValues(values: Record<string, unknown>): boolean {
  if (configMode.value) {
    for (const [name, value] of Object.entries(values)) {
      const field = configFields.value.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (field) configData[formKeyOf(field, configData)] = value;
    }
    return true;
  }

  // 列表页直接触发填表时，先打开新增弹窗再回填
  if (!formVisible.value) {
    if (!showAdd.value) return false;
    openAdd();
  }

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
    message.success(isEdit.value ? '编辑成功' : '新增成功');
    formVisible.value = false;
    await loadData();
    return true;
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) formErrors[item.field] = item.message;
      formError.value = ex.message || '操作失败';
    } else {
      formError.value = ex instanceof Error ? ex.message : '操作失败';
    }
    message.error(formError.value);
    return false;
  } finally {
    formLoading.value = false;
  }
}

// ── 详情 ──
async function openDetail(row: Record<string, unknown>) {
  Object.keys(detailData).forEach((key) => delete detailData[key]);
  Object.assign(detailData, row);
  detailVisible.value = true;
  const id = readRowId(row);
  setAiPageContext({ page: 'detail', mode: 'edit', id: id ?? 0, query: currentQuery() });
  if (id == null) return;
  try {
    const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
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
  if (id == null) return;
  try {
    await logic.remove(typePath.value, id);
    message.success('删除成功');
    await loadData();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '删除失败');
  }
}

async function handleRestore(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null) return;
  try {
    await logic.restore(typePath.value, id);
    message.success('恢复成功');
    await loadData();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '恢复失败');
  }
}

function handleBatchDelete() {
  if (!selectedKeys.value.length) return;
  dialog.warning({
    title: '批量删除',
    content: `确认删除选中的 ${selectedKeys.value.length} 条记录？`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await logic.deleteSelect(typePath.value, selectedKeys.value as (string | number)[]);
        message.success('批量删除成功');
        selectedKeys.value = [];
        await loadData();
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : '批量删除失败');
      }
    },
  });
}

// ── 导出 / 导入 ──
function handleExport(format: string) {
  if (!format) return;
  window.open(logic.getExportUrl(typePath.value, format), '_blank');
}

const importInput = ref<HTMLInputElement | null>(null);
const actionInput = ref<HTMLInputElement | null>(null);

function chooseImport() {
  importInput.value?.click();
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const res = await logic.importFile(typePath.value, file);
    message.success(res.message || '导入成功');
    await loadData();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '导入失败');
  }
}

// ── 自定义工具栏 ──
function toolbarButtonType(item: ToolbarItem): 'primary' | 'default' | 'tertiary' {
  const type = (item.type ?? '').toLowerCase();
  if (type === 'primary') return 'primary';
  if (type === 'outline') return 'tertiary';
  return 'default';
}

function currentQuery(): Record<string, unknown> {
  return buildSearchParams(searchFields.value, searchForm);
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
  if (!action) return;
  const params = id == null ? {} : { id };
  return cubeApi.client
    .request({ url: `${typePath.value}/${action}`, method: 'POST', params })
    .then(() => {
      message.success('操作成功');
      return loadData();
    })
    .catch((ex) => message.error(ex instanceof Error ? ex.message : '操作失败'));
}

function runToolbarItem(item: ToolbarItem) {
  if (item.requiresSelection && !selectedKeys.value.length) {
    message.warning('请先选择数据');
    return;
  }
  const exec = async () => {
    if (item.kind === 'link') {
      const url = item.url ?? '';
      const query = item.appendQuery ? new URLSearchParams(currentQuery() as any).toString() : '';
      const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
      window.open(target, item.target || '_self');
      return;
    }
    if (item.kind === 'upload') {
      pendingAction.value = item;
      actionInput.value?.click();
      return;
    }
    const params = withSelectedParams(item);
    const method = (item.method || 'GET').toUpperCase();
    try {
      await cubeApi.client.request({
        url: `${typePath.value}/${item.action}`,
        method,
        params: method === 'GET' ? params : undefined,
        data: method === 'GET' ? undefined : params,
      });
      message.success('操作成功');
      await loadData();
    } catch (ex) {
      message.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };

  if (item.confirm) {
    dialog.warning({
      title: item.displayName || item.name,
      content: item.confirm,
      positiveText: '确定',
      negativeText: '取消',
      onPositiveClick: exec,
    });
  } else {
    void exec();
  }
}

const pendingAction = ref<ToolbarItem | null>(null);

async function onActionFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const item = pendingAction.value;
  pendingAction.value = null;
  if (!file || !item) return;
  const form = new FormData();
  form.append('file', file);
  try {
    await cubeApi.client.request({
      url: `${typePath.value}/${item.action}`,
      method: 'POST',
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    message.success('上传成功');
    await loadData();
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '上传失败');
  }
}

// ── 高级（开发模式 + 系统管理员） ──
function handleDevelop(key: string) {
  const act = String(key ?? '');
  if (!act) return;
  const labels: Record<string, string> = {
    Backup: '备份数据',
    BackupAndExport: '备份并导出',
    Restore: '还原备份',
    Clear: '清空数据表',
  };
  dialog.warning({
    title: labels[act] ?? act,
    content: act === 'Clear' ? '将清空当前实体全部数据，且不可恢复，确认继续？' : `确认执行「${labels[act] ?? act}」？`,
    positiveText: '确定',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        const res: any = await cubeApi.client.get(`${typePath.value}/Develop`, { params: { act } });
        message.success(res.data?.message || '操作成功');
        if (act !== 'Backup') await loadData();
      } catch (ex) {
        message.error(ex instanceof Error ? ex.message : '操作失败');
      }
    },
  });
}

function rowProps(row: Record<string, unknown>) {
  return {
    onDblclick: () => {
      if (state.pageSetting?.enableTableDoubleClick === false) return;
      if (canEdit.value) openEdit(row);
      else void openDetail(row);
    },
  };
}

function statValue(field: DataField): string {
  if (!statData.value) return '';
  const value = rawFieldValue(statData.value, field);
  if (value === null || value === undefined || value === '') return '';
  return formatFieldValue(field, value);
}

// ── AI 助手上下文与填表桥接 ──
let unregisterAiFill: (() => void) | null = null;

// AI 填表目标常驻注册：表单弹窗打开时直接回填；列表页收到时自动打开新增弹窗
watch([formVisible, detailVisible], ([form, detail]) => {
  if (!form && !detail && !configMode.value) setAiPageContext({ page: 'list', mode: 'add', id: 0, query: currentQuery() });
});

// ── 生命周期 ──
watch(
  typePath,
  () => {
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
    selectedKeys.value = [];
    viewMode.value = 'table';
    resetAiPageContext();
    void loadMeta();
  },
);

onMounted(() => {
  unregisterAiFill = registerAiFillTarget(applyAiValues);
  void loadMeta();
  window.addEventListener('resize', onChartResize);
});

onBeforeUnmount(() => {
  unregisterAiFill?.();
  resetAiPageContext();
  window.removeEventListener('resize', onChartResize);
  if (chartTimer) clearTimeout(chartTimer);
  for (const instance of chartInstances.value) instance?.dispose();
});
</script>

<style scoped>
.dynamic-page {
  padding: 0 16px 16px;
}

.page-loading {
  display: block;
  padding: 48px 0;
  text-align: center;
}

.page-alert {
  margin-bottom: 12px;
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

.chart-item {
  width: 100%;
  height: 360px;
}

.stat-row {
  margin-top: 12px;
  font-size: 13px;
  color: var(--n-text-color-3);
}

.stat-title {
  font-weight: 600;
  color: var(--n-text-color-2);
}

.cell-image {
  max-width: 48px;
  max-height: 48px;
  border-radius: 4px;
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
</style>
