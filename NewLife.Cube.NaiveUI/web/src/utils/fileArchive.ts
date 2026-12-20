/**
 * 文件管理页的压缩与解压判定。
 *
 * 与最新 Vue 版保持一致：目录、归档自身、数据库文件和备份文件不再压缩；
 * 只有受支持的归档扩展名才显示解压入口。
 */

/** 支持解压的归档扩展名（小写，不含点） */
export const ARCHIVE_EXTENSIONS = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'] as const;

const ARCHIVE_SET: ReadonlySet<string> = new Set(ARCHIVE_EXTENSIONS);
const NON_COMPRESSIBLE_EXTENSIONS: ReadonlySet<string> = new Set([...ARCHIVE_EXTENSIONS, 'db', 'bak']);

/** 压缩/解压判定所需的最小条目信息 */
export interface ArchiveEntry {
  name: string;
  directory?: boolean;
}

/**
 * 取文件名最后一个扩展名并转小写。
 *
 * @param name 文件或目录名
 * @returns 扩展名；没有扩展名或仅以点结尾时返回空字符串（点开头的隐藏文件仍按末尾后缀判定）
 */
export function extensionOf(name: string): string {
  const text = name ?? '';
  const slash = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
  const fileName = slash >= 0 ? text.slice(slash + 1) : text;
  const index = fileName.lastIndexOf('.');
  return index >= 0 ? fileName.slice(index + 1).toLowerCase() : '';
}

/**
 * 是否是应排除的目录或上级目录导航项。
 *
 * @param entry 文件条目
 * @returns 目录、`.`、`..` 或空名称返回 true
 */
function isNonFile(entry: ArchiveEntry | null | undefined): boolean {
  if (!entry || entry.directory) return true;
  return !entry.name || entry.name === '.' || entry.name === '..';
}

/**
 * 是否允许压缩该条目。
 *
 * @param entry 文件条目
 * @returns 非目录、非归档、非 `.db`/`.bak` 的文件才允许压缩
 */
export function canCompressEntry(entry: ArchiveEntry | null | undefined): boolean {
  if (isNonFile(entry)) return false;
  return !NON_COMPRESSIBLE_EXTENSIONS.has(extensionOf(entry!.name));
}

/**
 * 是否提供解压入口。
 *
 * @param entry 文件条目
 * @returns 非目录且扩展名属于 zip/rar/7z/tar/gz/tgz/bz2/xz 时返回 true
 */
export function canDecompressEntry(entry: ArchiveEntry | null | undefined): boolean {
  if (isNonFile(entry)) return false;
  return ARCHIVE_SET.has(extensionOf(entry!.name));
}
