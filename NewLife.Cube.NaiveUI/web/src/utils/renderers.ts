/**
 * 自定义渲染器注册表（C-13）。
 *
 * - 列表字段：`DataField.view`（或 preset 写入的 renderer）命中注册名时接管单元格；
 * - 自定义工具栏：`ToolbarItem.kind=custom` + `renderer` 命中注册名时接管点击行为；
 * - 整页（M3）：页面元数据 `ui.view` 命中已注册组件时整页替换列表。
 *
 * 内置渲染器只依赖 naive-ui，业务可在 main.ts 中按需注册更多。
 */
import { h, type Component, type VNode } from 'vue';
import { NButton, NProgress, NTag } from 'naive-ui';
import type { DataField, ToolbarItem } from '@newlifex/cube';
import { t } from '@/utils/i18n';

/** 单元格渲染上下文 */
export interface CellRenderContext {
  field: DataField;
  record: Record<string, unknown>;
  value: unknown;
}

/** 单元格渲染器 */
export type CellRenderer = (context: CellRenderContext) => VNode | string | null;

/** 工具栏渲染上下文 */
export interface ToolbarRenderContext {
  item: ToolbarItem;
  selectedKeys: Array<string | number>;
  query: Record<string, unknown>;
  openUrl: (url: string, target?: string) => void;
  runAction: (action: string, params: Record<string, unknown>) => Promise<void>;
}

/** 工具栏渲染器 */
export type ToolbarRenderer = (context: ToolbarRenderContext) => void | Promise<void>;

const cellRenderers = new Map<string, CellRenderer>();
const toolbarRenderers = new Map<string, ToolbarRenderer>();
const pageRenderers = new Map<string, Component>();

/** 注册整页渲染器（M3 自定义页，name 对应页面元数据 ui.view） */
export function registerPageRenderer(name: string, component: Component): void {
  pageRenderers.set(name.toLowerCase(), component);
}

/** 取整页渲染器 */
export function getPageRenderer(name?: string | null): Component | null {
  return name ? pageRenderers.get(name.toLowerCase()) ?? null : null;
}

/** 注册单元格渲染器 */
export function registerCellRenderer(name: string, renderer: CellRenderer): void {
  cellRenderers.set(name.toLowerCase(), renderer);
}

/** 注册工具栏渲染器 */
export function registerToolbarRenderer(name: string, renderer: ToolbarRenderer): void {
  toolbarRenderers.set(name.toLowerCase(), renderer);
}

/** 取单元格渲染器 */
export function resolveCellRenderer(name?: string | null): CellRenderer | undefined {
  return name ? cellRenderers.get(name.toLowerCase()) : undefined;
}

/** 取工具栏渲染器 */
export function resolveToolbarRenderer(name?: string | null): ToolbarRenderer | undefined {
  return name ? toolbarRenderers.get(name.toLowerCase()) : undefined;
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  return Array.isArray(value) ? value.join(', ') : String(value);
}

function tagTypeOf(value: unknown): 'default' | 'success' | 'warning' | 'error' | 'info' {
  const text = textOf(value).toLowerCase();
  if (['true', '1', 'yes', 'enable', 'enabled', 'success', 'normal', 'ok', '在线'].some((item) => text.includes(item))) return 'success';
  if (['false', '0', 'no', 'disabled', 'error', 'fail', 'locked', '停用', '禁用'].some((item) => text.includes(item))) return 'error';
  if (['warning', 'pending', 'wait', '待', '预警'].some((item) => text.includes(item))) return 'warning';
  if (['info', 'running', '处理中'].some((item) => text.includes(item))) return 'info';
  return 'default';
}

registerCellRenderer('badge', ({ value }) => {
  const text = textOf(value);
  if (!text) return '';
  return h(NTag, { size: 'small', type: tagTypeOf(value), bordered: false }, { default: () => text });
});

registerCellRenderer('tag', ({ value }) => {
  const text = textOf(value);
  if (!text) return '';
  const parts = text.split(',').map((item) => item.trim()).filter(Boolean);
  return h(
    'span',
    { class: 'cell-tags' },
    parts.map((part) => h(NTag, { size: 'small', type: 'info', bordered: false }, { default: () => part })),
  );
});

registerCellRenderer('progress', ({ value }) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return textOf(value);
  const percent = number <= 1 ? Math.round(number * 100) : Math.round(number);
  return h(NProgress, { type: 'line', percentage: percent, height: 6, showIndicator: false });
});

registerCellRenderer('mono', ({ value }) => h('code', { class: 'cell-mono' }, textOf(value)));

registerCellRenderer('copy', ({ value }) => {
  const text = textOf(value);
  if (!text) return '';
  return h(
    NButton,
    {
      text: true,
      size: 'tiny',
      onClick: () => {
        void navigator.clipboard?.writeText(text);
      },
    },
    { default: () => text },
  );
});

registerCellRenderer('boolean', ({ value }) =>
  h(NTag, { size: 'small', type: value ? 'success' : 'default', bordered: false }, { default: () => (value ? t('common.trueLabel') : t('common.falseLabel')) }),
);

registerToolbarRenderer('copy-url', ({ item, openUrl }) => {
  void navigator.clipboard?.writeText(item.url ?? window.location.href);
  void openUrl;
});

registerToolbarRenderer('open-url', ({ item, openUrl }) => {
  if (item.url) openUrl(item.url, item.target || '_blank');
});

registerToolbarRenderer('run-action', ({ item, runAction, selectedKeys, query }) => {
  if (!item.action) return;
  const params: Record<string, unknown> = {};
  for (const name of item.include ?? []) {
    params[name] = name.toLowerCase() === 'keys' ? selectedKeys.join(',') : query[name];
  }
  return runAction(item.action, params);
});
