/**
 * Cron 表达式解析与归一（SPA-34r）。
 *
 * 后端把 Cron 字段标记为 `itemType=cron`，编辑器提供六段输入（秒 分 时 日 月 周）、
 * 常用模板与「人话预览」。星期允许 `MON` 这类英文缩写，提交前必须归一为数字，
 * 否则后端解析器可能直接拒绝。这里集中放纯函数，便于单测覆盖。
 */
import { t } from '@/utils/i18n';

/** 六段字段名，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** 段名 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段取值范围提示（占位符用） */
export const CRON_RANGES: Record<CronSegment, string> = {
  second: '0-59',
  minute: '0-59',
  hour: '0-23',
  day: '1-31',
  month: '1-12',
  week: '0-6',
};

/** 常用模板：名称为词条键，值为完整六段表达式 */
export const CRON_PRESETS: Array<{ key: string; value: string }> = [
  { key: 'cron.presetEveryMinute', value: '* * * * * *' },
  { key: 'cron.presetEvery5Minutes', value: '0 */5 * * * *' },
  { key: 'cron.presetEveryHour', value: '0 0 * * * *' },
  { key: 'cron.presetEveryDay9', value: '0 0 9 * * *' },
  { key: 'cron.presetWorkday9', value: '0 0 9 ? * 1-5' },
  { key: 'cron.presetMonday9', value: '0 0 9 ? * 1' },
  { key: 'cron.presetMonthly1', value: '0 0 0 1 * *' },
];

/** 星期英文缩写 → 数字（周日为 0，与常见 Cron 解析器一致） */
export const CRON_WEEK_MAP: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

/** 完整星期单词也接受（后端按整词查表，前端不能把 FRIDAY 截成 5DAY） */
const CRON_WEEK_FULL: Record<string, string> = {
  SUNDAY: '0',
  MONDAY: '1',
  TUESDAY: '2',
  WEDNESDAY: '3',
  THURSDAY: '4',
  FRIDAY: '5',
  SATURDAY: '6',
};

/** 数字星期 → 词条键 */
const WEEK_LABEL_KEYS: Record<string, string> = {
  '0': 'cron.weekSun',
  '1': 'cron.weekMon',
  '2': 'cron.weekTue',
  '3': 'cron.weekWed',
  '4': 'cron.weekThu',
  '5': 'cron.weekFri',
  '6': 'cron.weekSat',
};

/**
 * 把星期一段里的英文单词替换成数字，支持区间、枚举与 `MON#2` 这类写法。
 *
 * 按整段字母匹配（而不是固定 3 个字符），既能识别 `MON` 也能识别 `FRIDAY`；
 * 无法识别的单词原样保留，交给后端报错，而不是拼出一个非法表达式。
 *
 * @param part 第六段原文，如 `MON-FRI`、`MON,WED`、`1-5`
 * @returns 归一后的字符串，如 `1-5`、`1,3`
 */
export function normalizeWeekSegment(part: string): string {
  return (part ?? '').replace(/[A-Za-z]+/g, (word) => {
    const upper = word.toUpperCase();
    return CRON_WEEK_MAP[upper] ?? CRON_WEEK_FULL[upper] ?? word;
  });
}

/**
 * 归一化整条 Cron 表达式：折叠空白，只对第六段替换星期缩写。
 *
 * 只处理六段写法；段数不足时保持原样（由编辑器提示），不猜测缺省段。
 *
 * @param input 表达式原文
 * @returns 归一后的表达式
 */
export function normalizeCron(input: string | null | undefined): string {
  const parts = (input ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return parts.map((part, index) => (index === 5 ? normalizeWeekSegment(part) : part)).join(' ');
}

/**
 * 拆分 Cron 表达式为六段，缺失段用 `*` 补齐。
 *
 * @param input 表达式
 * @returns 固定长度 6 的段数组
 */
export function splitCron(input: string | null | undefined): string[] {
  const parts = (input ?? '').trim().split(/\s+/).filter(Boolean);
  return CRON_SEGMENTS.map((_, index) => parts[index] ?? '*');
}

/**
 * 段数是否完整（六段）。
 *
 * 空表达式视为「未填写」，不算段数不足，避免新增表单一打开就报错。
 *
 * @param input 表达式
 * @returns 空串返回 true；非空但不足六段返回 false
 */
export function isCronComplete(input: string | null | undefined): boolean {
  const parts = (input ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length === 0 || parts.length === 6;
}

/** 数字星期转成「周一」等整词 */
function weekName(value: string): string {
  const key = WEEK_LABEL_KEYS[value];
  return key ? t(key) : value;
}

/**
 * 把单段翻译成人话：覆盖通配、任意、步进、区间、枚举几种常见写法。
 *
 * @param segment 段名
 * @param value 段原文
 * @returns 人话描述
 */
export function describeCronSegment(segment: CronSegment, value: string): string {
  const text = (value ?? '').trim() || '*';
  if (segment === 'week' && text === '?') return t('cron.anyWeek');

  const unit = t(`cron.unit.${segment}`);
  if (text === '*') return t('cron.everyUnit', unit);
  if (text === '?') return t('cron.anyUnit', unit);

  const step = /^\*\/(\d+)$/.exec(text);
  if (step) return t('cron.everyStep', step[1], unit);

  const range = /^(\S+)-(\S+)$/.exec(text);
  if (range) {
    const from = segment === 'week' ? weekName(range[1]) : range[1];
    const to = segment === 'week' ? weekName(range[2]) : range[2];
    return t('cron.rangeUnit', from, to, unit);
  }

  const list = text.split(',');
  if (list.length > 1) {
    const names = list.map((item) => (segment === 'week' ? weekName(item) : item));
    return t('cron.listUnit', names.join(' / '), unit);
  }

  // 星期用「周一」这样的整词，不再套「第 … 星期」的模板
  if (segment === 'week') return weekName(text);

  return t('cron.atUnit', text, unit);
}

/**
 * 生成整条表达式的「人话预览」。
 *
 * @param input 表达式
 * @returns 分段描述拼接；段数不足或为空时返回空串（由编辑器给出提示）
 */
export function describeCron(input: string | null | undefined): string {
  if (!isCronComplete(input)) return '';
  const text = (input ?? '').trim();
  if (!text) return '';
  const segments = splitCron(text);
  return CRON_SEGMENTS.map((name, index) => describeCronSegment(name, segments[index])).join(t('cron.joiner'));
}
