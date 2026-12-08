/**
 * 按用途设计页面（SPA-66r）。
 *
 * 面向特定数据的页面不做「千篇一律的增删改查」：审计日志页要一眼看出本次操作是否成功、
 * 详细信息要有足够宽度，而不是把结论和明细挤成两列窄格子。
 *
 * 这里集中放「根据字段语义决定列宽与渲染方式」的纯逻辑，供列表页与单测共用。
 */

/** 列用途分类 */
export type ColumnPurpose = 'result' | 'detail' | 'time' | 'action' | 'default';

/** 列用途判定结果 */
export interface ColumnPurposeInfo {
  /** 用途分类 */
  purpose: ColumnPurpose;
  /** 是否为审计结论列（成功/失败） */
  isResult: boolean;
  /** 是否为详情列（长文本，需要宽） */
  isDetail: boolean;
}
/** 结论列字段名：审计日志用布尔 Success 表示结论，其余状态列只在无数据源时才按结论着色 */
const RESULT_NAMES = new Set(['success', 'issuccess', 'result']);

/** 详情列字段名 */
const DETAIL_NAMES = new Set(['remark', 'detail', 'details', 'message', 'content', 'trace', 'description']);

/** 时间列字段名 */
const TIME_NAMES = new Set(['createtime', 'updatetime', 'time', 'timestamp', 'starttime', 'endtime']);

/** 操作列字段名 */
const ACTION_NAMES = new Set(['action', 'operation', 'method', 'category']);

/**
 * 判定列的用途。
 *
 * 只按字段名与类型判定，不依赖具体页面：结论列是布尔语义的 Success/Result，
 * 详情列是长文本字段，其余按默认处理。业务状态列（Status + 数据字典）不是结论列，
 * 否则「待付款」会被渲染成「成功」。
 *
 * @param name 字段名（大小写不敏感）
 * @param typeName CLR 类型名
 * @param hasDataSource 是否带数据字典（枚举/字典列按普通字典展示）
 * @returns 用途信息
 */
export function columnPurpose(name: string, typeName?: string, hasDataSource = false): ColumnPurposeInfo {
  const key = (name ?? '').trim().toLowerCase();
  const type = (typeName ?? '').trim().toLowerCase();
  if (RESULT_NAMES.has(key) && !hasDataSource) {
    return { purpose: 'result', isResult: true, isDetail: false };
  }
  if (DETAIL_NAMES.has(key)) {
    return { purpose: 'detail', isResult: false, isDetail: true };
  }
  if (TIME_NAMES.has(key) || type === 'datetime' || type === 'datetimeoffset' || type === 'date') {
    return { purpose: 'time', isResult: false, isDetail: false };
  }
  if (ACTION_NAMES.has(key)) {
    return { purpose: 'action', isResult: false, isDetail: false };
  }
  return { purpose: 'default', isResult: false, isDetail: false };
}

/**
 * 审计日志页的列宽建议。
 *
 * 后端已通过 `minWidth` / `columnMaxWidth` 下发区间，这里只对未声明区间的列补默认值：
 * 结论列窄而醒目、详情列最宽、时间列适中。已声明区间的列不覆盖，尊重后端配置。
 *
 * @param name 字段名
 * @param typeName CLR 类型名
 * @param declared 是否已由后端声明列宽区间
 * @returns 列宽；未声明且无法判定时返回 undefined
 */
export function auditColumnWidth(
  name: string,
  typeName: string | undefined,
  declared: boolean,
): { minWidth: number; columnMaxWidth: number } | undefined {
  if (declared) return undefined;
  const info = columnPurpose(name, typeName);
  switch (info.purpose) {
    case 'result':
      return { minWidth: 90, columnMaxWidth: 120 };
    case 'detail':
      return { minWidth: 320, columnMaxWidth: 640 };
    case 'time':
      return { minWidth: 90, columnMaxWidth: 160 };
    case 'action':
      return { minWidth: 100, columnMaxWidth: 180 };
    default:
      return undefined;
  }
}

/**
 * 结论值归一为「成功 / 失败 / 未知」。
 *
 * @param value 单元格原始值
 * @returns 结论枚举
 */
export function auditResultOf(value: unknown): 'success' | 'failed' | 'unknown' {
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 'True') return 'success';
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'False') return 'failed';
  return 'unknown';
}
