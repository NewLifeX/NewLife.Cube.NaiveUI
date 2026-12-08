import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '@/utils/i18n';
import {
  CRON_PRESETS,
  describeCron,
  describeCronSegment,
  isCronComplete,
  normalizeCron,
  normalizeWeekSegment,
  splitCron,
} from '@/utils/cron';
import { buildSubmitData, normalizeFieldValue } from '@/utils/form';
import type { DataField } from '@newlifex/cube';

afterEach(() => setLanguage('zh-CN'));

describe('Cron 表达式归一（SPA-34r）', () => {
  it('星期英文缩写归一为数字，支持枚举与区间', () => {
    expect(normalizeWeekSegment('MON-FRI')).toBe('1-5');
    expect(normalizeWeekSegment('MON,WED,FRI')).toBe('1,3,5');
    expect(normalizeWeekSegment('SUN')).toBe('0');
    // 无法识别的词保持原样，交由后端报错，而不是静默改写
    expect(normalizeWeekSegment('XYZ')).toBe('XYZ');
  });

  it('只替换第六段的星期，其余段与空白原样折叠', () => {
    expect(normalizeCron('0  0 9 ?  *  MON-FRI ')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCron('')).toBe('');
    expect(normalizeCron(null)).toBe('');
    // 段数不足时保持原样，不猜测缺省段
    expect(normalizeCron('0 MON')).toBe('0 MON');
  });

  it('整段字母匹配：完整单词不会被截断成半截数字', () => {
    // 按固定 3 字符替换会把 FRIDAY 变成 5DAY，产生非法表达式
    expect(normalizeWeekSegment('FRIDAY')).toBe('5');
    expect(normalizeWeekSegment('MONDAY-FRIDAY')).toBe('1-5');
    expect(normalizeWeekSegment('WED#2')).toBe('3#2');
    expect(normalizeWeekSegment('TUE2')).toBe('22');
    // 无法识别的单词原样保留，交由后端报错
    expect(normalizeWeekSegment('FUNDAY')).toBe('FUNDAY');
  });

  it('拆段固定六项，缺失补通配符', () => {
    expect(splitCron('0 0 9 * * 1')).toEqual(['0', '0', '9', '*', '*', '1']);
    expect(splitCron('0 0 9')).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(splitCron('   ')).toEqual(['*', '*', '*', '*', '*', '*']);
  });

  it('段数不足给出提示标志，空值不算错误', () => {
    expect(isCronComplete('')).toBe(true);
    expect(isCronComplete('* * * * * *')).toBe(true);
    expect(isCronComplete('0 0 9 * *')).toBe(false);
    expect(isCronComplete('0 0 9 * * * *')).toBe(false);
  });
});

describe('Cron 人话预览', () => {
  it('覆盖通配、步进、区间、枚举与星期整词', () => {
    expect(describeCronSegment('minute', '*')).toBe('每分钟');
    expect(describeCronSegment('minute', '*/5')).toBe('每 5 个分钟');
    expect(describeCronSegment('hour', '9-17')).toBe('9 至 17 的每小时');
    expect(describeCronSegment('day', '1,15')).toBe('每天中的 1 / 15');
    expect(describeCronSegment('week', '1-5')).toBe('周一 至 周五 的每周');
    expect(describeCronSegment('week', '?')).toBe('每周任意一天');
  });

  it('整条表达式逐段拼接，段数不足或不填时为空', () => {
    expect(describeCron('0 0 9 * * *')).toContain('第 0 秒钟');
    expect(describeCron('0 0 9 * * *')).toContain('第 0 分钟');
    expect(describeCron('0 0 9 * * *')).toContain('第 9 小时');
    expect(describeCron('0 0 9 * *')).toBe('');
    expect(describeCron('')).toBe('');
  });

  it('模板都是合法六段表达式', () => {
    for (const preset of CRON_PRESETS) {
      expect(splitCron(preset.value)).toHaveLength(6);
      expect(isCronComplete(preset.value)).toBe(true);
    }
  });

  it('英文环境下预览走英文词表', () => {
    setLanguage('en-US');
    expect(describeCronSegment('minute', '*')).toBe('Every minute');
    expect(describeCron('0 0 9 * * *')).toContain('At hour 9');
  });
});

describe('Cron 字段提交归一', () => {
  const cronField = (patch: Partial<DataField> = {}): DataField => ({ name: 'Cron', typeName: 'String', itemType: 'cron', ...patch });

  it('提交前把星期缩写归一为数字', () => {
    expect(normalizeFieldValue(cronField(), '0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(buildSubmitData([cronField()], { cron: '0 0 9 * * MON' }, 'Id', false)).toEqual({ Cron: '0 0 9 * * 1' });
  });

  it('非 Cron 字段不受影响', () => {
    const text = { name: 'Name', typeName: 'String' } as DataField;
    expect(normalizeFieldValue(text, '0 0 9 * * MON')).toBe('0 0 9 * * MON');
  });
});
