/**
 * 个人数据导出纯逻辑。
 *
 * 请求由带认证头的共享 API 客户端以 blob 发起，令牌不进入 URL；
 * 成功后优先使用响应 Content-Disposition 中的文件名，缺失时回退默认文件名。
 */

/** 个人数据导出地址（只导出当前登录用户，后端拒绝代下他人数据） */
export const PERSONAL_DATA_URL = '/api/Admin/User/ExportData';

/** 响应未提供文件名时使用的默认文件名 */
export const DEFAULT_PERSONAL_DATA_FILENAME = 'personal-data.json';

/** 导出请求函数：固定 blob 响应类型 */
export type PersonalDataGet = (
  url: string,
  config: { responseType: 'blob' },
) => Promise<unknown>;

/**
 * 读取响应头，兼容 AxiosHeaders 的 get() 与普通对象。
 *
 * @param headers 响应头
 * @param name 头名称（大小写不敏感）
 */
export function readResponseHeader(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const record = headers as Record<string, unknown> & { get?: (key: string) => unknown };
  if (typeof record.get === 'function') {
    try {
      const value = record.get(name);
      if (value !== undefined && value !== null) return String(value);
    } catch {
      /* 非标准 headers 对象时继续按普通对象查找 */
    }
  }
  const target = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() !== target) continue;
    const value = record[key];
    if (value !== undefined && value !== null) return String(value);
  }
  return null;
}

/**
 * 从 Content-Disposition 中提取文件名（优先 RFC 5987 的 filename*，其次 filename）。
 *
 * @param disposition Content-Disposition 响应头
 */
export function parseContentDispositionFilename(disposition: unknown): string | null {
  if (typeof disposition !== 'string' || !disposition.trim()) return null;
  const value = disposition.trim();

  const extended = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(value);
  if (extended?.[1]) {
    let raw = extended[1].trim().replace(/^"|"$/g, '');
    try {
      raw = decodeURIComponent(raw);
    } catch {
      /* 编码损坏时保留原值 */
    }
    if (raw) return raw;
  }

  const plain = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i.exec(value);
  const raw = plain?.[1] ?? plain?.[2];
  return raw?.trim() || null;
}

/**
 * 生成安全的下载文件名：只保留最后一段并去除控制字符，避免路径穿越。
 *
 * @param filename 候选文件名
 * @param fallback 回退文件名
 */
export function sanitizeDownloadFilename(
  filename: string | null | undefined,
  fallback: string = DEFAULT_PERSONAL_DATA_FILENAME,
): string {
  const cleaned = (filename ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return fallback;
  const base = cleaned.split(/[\\/]/).pop()?.trim() ?? '';
  if (!base || base === '.' || base === '..') return fallback;
  return base;
}

/**
 * 从响应头解析最终下载文件名。
 *
 * @param headers 响应头
 * @param fallback 回退文件名
 */
export function resolveExportFilename(
  headers: unknown,
  fallback: string = DEFAULT_PERSONAL_DATA_FILENAME,
): string {
  const disposition = readResponseHeader(headers, 'content-disposition');
  return sanitizeDownloadFilename(parseContentDispositionFilename(disposition), fallback);
}

function isBlobValue(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function resolveBlobPayload(response: unknown): { blob: Blob | null; headers: unknown } {
  if (isBlobValue(response)) return { blob: response, headers: undefined };
  if (response && typeof response === 'object') {
    const record = response as { data?: unknown; headers?: unknown };
    if (isBlobValue(record.data)) return { blob: record.data, headers: record.headers };
  }
  return { blob: null, headers: undefined };
}

/**
 * 导出接口出错时可能以 blob 形式返回 JSON 错误信封（code 非 0）。
 * 成功导出的个人数据没有顶层数字 code，因此可在触发下载前识别并抛出后端消息。
 */
async function rejectErrorEnvelope(blob: Blob, headers: unknown): Promise<void> {
  const contentType = (readResponseHeader(headers, 'content-type') || blob.type || '').toLowerCase();
  if (!contentType.includes('json')) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(await blob.text());
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const envelope = parsed as { code?: unknown; message?: unknown };
  if (typeof envelope.code === 'number' && envelope.code !== 0) {
    const message = typeof envelope.message === 'string' ? envelope.message.trim() : '';
    throw new Error(message || 'export failed');
  }
}

/**
 * 拉取个人数据文件并触发浏览器下载。
 *
 * 请求使用 blob + 共享客户端的认证头，不把令牌写进地址；响应为空或不是 Blob 时抛错，
 * 由页面统一提示并恢复 loading 状态。
 *
 * @param get 带认证的请求函数（如 cubeApi.client.get）
 * @param fallbackFilename 响应未给文件名时的回退
 * @returns 实际使用的下载文件名
 */
export async function downloadPersonalData(
  get: PersonalDataGet,
  fallbackFilename: string = DEFAULT_PERSONAL_DATA_FILENAME,
): Promise<string> {
  const response = await get(PERSONAL_DATA_URL, { responseType: 'blob' });
  const { blob, headers } = resolveBlobPayload(response);
  if (!blob || blob.size === 0) throw new Error('empty export');
  await rejectErrorEnvelope(blob, headers);

  const filename = resolveExportFilename(headers, fallbackFilename);
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
  return filename;
}
