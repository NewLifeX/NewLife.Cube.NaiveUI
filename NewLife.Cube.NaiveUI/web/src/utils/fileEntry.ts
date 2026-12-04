/**
 * 文件/文件夹名称校验（H-05 新建与重命名）。
 *
 * 后端会再次校验并返回错误消息；前端先做同一规则拦截，避免无谓请求。
 */

/** 名称校验结果 */
export type EntryNameError = 'empty' | 'invalid' | '';

/**
 * 校验名称
 *
 * @param name 用户输入
 * @returns 空字符串表示合法；empty 表示空名称；invalid 表示含 `/`、`\` 或 `..`
 */
export function validateEntryName(name: string): EntryNameError {
  const text = (name ?? '').trim();
  if (!text) return 'empty';
  if (text.includes('/') || text.includes('\\') || text.includes('..')) return 'invalid';
  return '';
}
