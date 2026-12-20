// 文件管理：压缩/解压入口按条目类型判定，覆盖全部归档扩展名与排除项
import { describe, expect, it } from 'vitest';
import {
  ARCHIVE_EXTENSIONS,
  canCompressEntry,
  canDecompressEntry,
  extensionOf,
} from '@/utils/fileArchive';

describe('文件扩展名', () => {
  it('大小写不敏感，复合归档取末尾扩展名', () => {
    expect(extensionOf('Report.PDF')).toBe('pdf');
    expect(extensionOf('bundle.tar.gz')).toBe('gz');
    expect(extensionOf('bundle.TAR.XZ')).toBe('xz');
    expect(extensionOf('README')).toBe('');
    expect(extensionOf('folder\\archive.7z')).toBe('7z');
  });
});

describe('解压入口', () => {
  const archives = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'];

  it('识别 zip/rar/7z/tar/gz/tgz/bz2/xz 及大写、复合后缀', () => {
    expect([...ARCHIVE_EXTENSIONS]).toEqual(archives);
    for (const ext of archives) {
      expect(canDecompressEntry({ name: `backup.${ext}`, directory: false })).toBe(true);
      expect(canDecompressEntry({ name: `BACKUP.${ext.toUpperCase()}`, directory: false })).toBe(true);
    }
    expect(canDecompressEntry({ name: 'bundle.tar.gz' })).toBe(true);
    expect(canDecompressEntry({ name: 'bundle.tar.bz2' })).toBe(true);
    expect(canDecompressEntry({ name: '.zip' })).toBe(true);
  });

  it('目录、普通文件、伪归档名与不支持的归档后缀不提供解压', () => {
    expect(canDecompressEntry({ name: 'folder.zip', directory: true })).toBe(false);
    expect(canDecompressEntry({ name: 'notes.txt' })).toBe(false);
    expect(canDecompressEntry({ name: 'data.sqlite' })).toBe(false);
    expect(canDecompressEntry({ name: 'archive.jar' })).toBe(false);
    expect(canDecompressEntry({ name: 'archive.zipx' })).toBe(false);
    expect(canDecompressEntry({ name: 'archive.gz.txt' })).toBe(false);
    expect(canDecompressEntry({ name: '..', directory: true })).toBe(false);
    expect(canDecompressEntry(null)).toBe(false);
  });
});

describe('压缩入口', () => {
  it('普通文件、无后缀文件与隐藏配置可压缩', () => {
    expect(canCompressEntry({ name: 'notes.txt', directory: false })).toBe(true);
    expect(canCompressEntry({ name: 'photo.JPG' })).toBe(true);
    expect(canCompressEntry({ name: 'README' })).toBe(true);
    expect(canCompressEntry({ name: '.env' })).toBe(true);
  });

  it('目录、上级目录、全部归档以及 .db/.bak 不参与压缩', () => {
    expect(canCompressEntry({ name: 'docs', directory: true })).toBe(false);
    expect(canCompressEntry({ name: 'folder.txt', directory: true })).toBe(false);
    expect(canCompressEntry({ name: '..', directory: true })).toBe(false);
    expect(canCompressEntry({ name: '..' })).toBe(false);
    expect(canCompressEntry({ name: '.' })).toBe(false);
    for (const ext of ARCHIVE_EXTENSIONS) {
      expect(canCompressEntry({ name: `archive.${ext}` })).toBe(false);
      expect(canCompressEntry({ name: `ARCHIVE.${ext.toUpperCase()}` })).toBe(false);
    }
    expect(canCompressEntry({ name: 'app.db' })).toBe(false);
    expect(canCompressEntry({ name: 'app.DB' })).toBe(false);
    expect(canCompressEntry({ name: 'app.bak' })).toBe(false);
    expect(canCompressEntry({ name: 'app.BAK' })).toBe(false);
    expect(canCompressEntry({ name: '.db' })).toBe(false);
    expect(canCompressEntry({ name: '.bak' })).toBe(false);
    expect(canCompressEntry({ name: 'bundle.tar.gz' })).toBe(false);
    expect(canCompressEntry(null)).toBe(false);
  });
});
