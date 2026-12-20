/**
 * 数据库管理页的下载工具。
 *
 * `BackupAndDownload` 返回 zip，`Download` 返回表结构 XML；
 * 两者都走二进制请求。后端失败时可能仍把 JSON 错误包在 Blob 里，
 * 这里统一识别有效文件、读取服务端报错，并生成约定的下载文件名。
 */

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function messageOf(value: unknown): string {
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return '';
    if (/^<!doctype html|^<html[\s>]/i.test(text)) return '';
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        return messageOf(JSON.parse(text));
      } catch {
        return '';
      }
    }
    return text.length <= 500 ? text : '';
  }
  if (!value || typeof value !== 'object') return '';
  if (value instanceof Error) return value.message.trim();

  const record = value as Record<string, unknown>;
  for (const key of ['message', 'Message', 'description', 'Description', 'title', 'Title', 'error', 'Error', 'detailsMessage', 'DetailsMessage']) {
    const text = record[key];
    if (typeof text === 'string' && text.trim()) return text.trim();
  }
  return '';
}

function blobFromResponse(response: unknown): Blob | null {
  if (isBlob(response)) return response;
  if (response && typeof response === 'object') {
    const data = (response as { data?: unknown }).data;
    if (isBlob(data)) return data;
  }
  return null;
}

/**
 * 识别 Blob 是否是服务端返回的错误正文。
 *
 * @param blob 下载响应体
 * @returns `null` 表示不是错误正文；空字符串表示是错误正文但没有可读消息；否则为服务端消息
 */
async function readBlobError(blob: Blob): Promise<string | null> {
  const type = (blob.type || '').toLowerCase();
  const headBuffer = blob.slice(0, 4096);
  const head = (await headBuffer.text()).replace(/^\uFEFF/, '').trimStart();
  const isJson = type.includes('json');
  const isHtml = type.includes('text/html') || type.includes('application/xhtml') || /^<!doctype html|^<html[\s>]/i.test(head);
  const isPlainText = type.startsWith('text/plain');
  const looksJson = head.startsWith('{') || head.startsWith('[');
  if (!isJson && !isHtml && !isPlainText && !looksJson) return null;
  if (isHtml) return '';

  if (isJson || looksJson) {
    const text = headBuffer.size < blob.size ? await blob.text() : head;
    try {
      return messageOf(JSON.parse(text.replace(/^\uFEFF/, '')));
    } catch {
      return '';
    }
  }
  if (isPlainText) {
    const text = head.trim();
    return text.length <= 500 ? text : '';
  }
  return null;
}

/**
 * 从 Axios 响应或直接返回的 Blob 中取出可保存的二进制。
 *
 * @param response 请求返回的 AxiosResponse 或 Blob
 * @param fallbackMessage 没有可读错误时的本地化兜底文案
 * @returns 非空且不是错误正文的 Blob
 */
export async function resolveDownloadBlob(response: unknown, fallbackMessage: string): Promise<Blob> {
  const blob = blobFromResponse(response);
  if (!blob) {
    const payload = response && typeof response === 'object' && 'data' in response ? (response as { data?: unknown }).data : response;
    throw new Error(messageOf(payload) || fallbackMessage);
  }
  if (blob.size === 0) throw new Error(fallbackMessage);

  const serverMessage = await readBlobError(blob);
  if (serverMessage !== null) throw new Error(serverMessage || fallbackMessage);
  return blob;
}

/**
 * 读取下载失败原因；优先使用 Blob 里的后端消息，读不到再退回 Error 或本地兜底文案。
 *
 * @param error 捕获到的异常
 * @param fallbackMessage 本地化兜底文案
 * @returns 可展示给用户的错误消息
 */
export async function getDownloadErrorMessage(error: unknown, fallbackMessage: string): Promise<string> {
  let bodyMessage: string | null = null;
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: unknown }).response;
    if (response && typeof response === 'object') {
      const data = (response as { data?: unknown }).data;
      bodyMessage = isBlob(data) ? await readBlobError(data) : messageOf(data);
    }
  }
  if (bodyMessage) return bodyMessage;
  if (bodyMessage === '') return fallbackMessage;
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return messageOf(error) || fallbackMessage;
}

/**
 * 备份并下载的 zip 文件名，日期取 UTC 的 yyyyMMdd。
 *
 * @param name 数据库连接名
 * @param now 当前时间，可注入以便单测
 * @returns 形如 `Main_20261221.zip` 的文件名
 */
export function dbBackupFileName(name: string, now: Date = new Date()): string {
  const date = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${name}_${date}.zip`;
}

/**
 * 表结构下载的 XML 文件名。
 *
 * @param name 数据库连接名
 * @returns 形如 `Main.xml` 的文件名
 */
export function dbSchemaFileName(name: string): string {
  return `${name}.xml`;
}
