/**
 * 列宽最小最大自适应（SPA-21s）。
 *
 * 后端 `ListField.MinWidth` / `ListField.ColumnMaxWidth` 以 `minWidth` / `columnMaxWidth`
 * 下发到元数据。声明区间的列按内容在区间内撑开：短内容贴着最小值，长内容撑到上限后省略并以悬浮提示看全文。
 * 未声明区间的列完全沿用共享包 `resolveColumnWidth` 的既有规则（数值/时间等定宽，字符串自适应）。
 *
 * NaiveUI 的 DataTableColumn 支持 `minWidth` / `maxWidth`（maxWidth 配合 ellipsis 生效），
 * 这里只做「元数据 → 列属性」的纯映射，便于单测。
 */

/** 列宽相关的最小元数据结构，避免工具函数依赖 UI 框架类型 */
export interface WidthMeta {
  /** 字段名 */
  name?: string;
  /** 后端下发的列最小宽度（像素） */
  minWidth?: number;
  /** 后端下发的列最大宽度（像素），超过后省略 */
  columnMaxWidth?: number;
  /** 已由呈现配置给出的固定列宽 */
  width?: number | 'auto';
}

/** 解析后的列宽约束 */
export interface ColumnWidthRange {
  /** 最小宽度 */
  minWidth?: number;
  /** 最大宽度（超过后省略） */
  maxWidth?: number;
  /** 固定宽度。区间列不设固定宽度，交给内容撑开 */
  width?: number;
  /** 是否命中「声明区间」规则 */
  ranged: boolean;
}

/** 读取像素值：非正数、非数字与缺省一律视为未声明 */
function px(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : undefined;
}

/**
 * 计算列的宽度约束。
 *
 * - 同时声明 min/max：按内容在区间内自适应；上游已给出固定 `width` 时丢弃固定宽度，
 *   否则固定宽度会覆盖区间，区间形同虚设；
 * - 只声明一端：最小宽度直接生效，最大宽度在缺省最小宽度时取自身（保证不塌缩）；
 * - min > max：按 max 收敛，避免出现不可能满足的区间；
 * - 未声明：原样返回调用方传入的固定宽度，不改变既有列宽规则。
 *
 * @param field 字段元数据（至少含 name，可含 minWidth / columnMaxWidth / width）
 * @param fallbackWidth 共享包 resolveColumnWidth 解析出的默认固定宽度（未声明区间时透传）
 * @returns 列宽约束
 */
export function resolveColumnWidthRange(field: WidthMeta, fallbackWidth?: number): ColumnWidthRange {
  const min = px(field.minWidth);
  const max = px(field.columnMaxWidth);

  if (min === undefined && max === undefined) {
    return { width: fallbackWidth, ranged: false };
  }

  // 单端声明：另一端起兜底作用
  let lower = min ?? max!;
  let upper = max ?? min!;
  if (lower > upper) [lower, upper] = [upper, lower];

  // 区间相等等价于固定宽度，但仍按区间语义处理（省略行为一致）
  return { minWidth: lower, maxWidth: upper, ranged: true };
}

/**
 * 列是否需要截断省略。
 *
 * 只有声明了最大宽度的列才省略；未声明的列保持既有行为，避免误伤现有效果。
 *
 * @param range 列宽约束
 * @returns 是否省略
 */
export function shouldEllipsisColumn(range: ColumnWidthRange): boolean {
  return range.ranged && range.maxWidth !== undefined;
}

/**
 * 悬浮提示文案：超过最大宽度的长文本需要能看全文。
 *
 * @param raw 原始值（未截断）
 * @param range 列宽约束
 * @returns 悬浮提示文本；无需提示时返回空串
 */
export function columnTooltipText(raw: unknown, range: ColumnWidthRange): string {
  if (!shouldEllipsisColumn(range) || raw === null || raw === undefined) return '';
  const text = String(raw);
  return text;
}

/** 列宽 CSS 自定义属性名前缀：单元格样式据此读取上限 */
const MAX_VAR_PREFIX = '--cube-col-max-';

/**
 * 列的上限 CSS 变量名。
 *
 * NaiveUI 的列只支持 `minWidth`/`width`，没有 `maxWidth`；上限由单元格样式通过
 * CSS 自定义属性读取并裁成省略号，因此这里生成一个稳定的变量名。
 *
 * @param columnKey 列键（字段名）
 * @returns CSS 自定义属性名，如 `--cube-col-max-Remark`
 */
export function columnMaxWidthVar(columnKey: string): string {
  const safe = String(columnKey ?? '').replace(/[^\w-]/g, '_') || 'col';
  return `${MAX_VAR_PREFIX}${safe}`;
}

/**
 * 图表/表格容器上的行内样式：把每列的最大宽度写成 CSS 自定义属性。
 *
 * 只输出声明了上限的列；空对象表示没有需要约束的列。
 *
 * @param ranges 列键 → 列宽约束
 * @returns 可直接绑定到 `style` 的对象
 */
export function columnMaxWidthStyle(ranges: Record<string, ColumnWidthRange>): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [key, range] of Object.entries(ranges)) {
    if (range?.ranged && range.maxWidth !== undefined) style[columnMaxWidthVar(key)] = `${range.maxWidth}px`;
  }
  return style;
}

/**
 * 单元格内层容器的样式：读取本列上限变量，超出即省略。
 *
 * 直接作用在单元格内容上（而不是 `<col>`），既适配 NaiveUI 的表格结构，
 * 又能在未声明上限的列上自动退化为普通文本。
 *
 * @param columnKey 列键
 * @returns 内联样式
 */
export function columnCellStyle(columnKey: string): Record<string, string> {
  return { '--cube-max': `var(${columnMaxWidthVar(columnKey)}, 100%)` };
}
