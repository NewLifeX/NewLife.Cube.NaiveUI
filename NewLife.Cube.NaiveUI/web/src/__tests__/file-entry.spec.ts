// 文件名称校验单测：空名称、路径分隔符与上级路径片段
import { describe, expect, it } from 'vitest';
import { validateEntryName } from '@/utils/fileEntry';

describe('文件名称校验', () => {
  it('合法名称通过', () => {
    expect(validateEntryName('2026-12')).toBe('');
    expect(validateEntryName('  成绩单.xlsx  ')).toBe('');
  });

  it('空名称被拒绝', () => {
    expect(validateEntryName('')).toBe('empty');
    expect(validateEntryName('   ')).toBe('empty');
  });

  it('含路径分隔符或上级路径片段被拒绝', () => {
    expect(validateEntryName('a/b')).toBe('invalid');
    expect(validateEntryName('a\\b')).toBe('invalid');
    expect(validateEntryName('..')).toBe('invalid');
    expect(validateEntryName('a..b')).toBe('invalid');
  });
});
