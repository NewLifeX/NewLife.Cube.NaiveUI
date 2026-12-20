/**
 * 表单提交与校验。
 *
 * 提交时只回传表单字段（避免把列表行的冗余键写回后端），并按字段类型归一化。
 * 校验覆盖：必填（含 requiredWhen）、长度上限、邮箱/手机/网址格式、数值与 JSON 合法性。
 */
import type { DataField, FieldError } from '@newlifex/cube';
import { resolveModelKey, resolveWidget } from '@newlifex/cube';
import { t } from '@/utils/i18n';
import { normalizeCron } from '@/utils/cron';
import { isMapKeyField, isPlainNumericSearch, readMapProvider, type SearchField } from '@/utils/mapSearch';
import { isUserField } from '@/utils/search';

/** 数值类型名（小写） */
const NUMERIC_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float',
]);

/** 多值拆分（与 format.splitMultiValue 同口径，避免表单模块依赖展示模块） */
function splitMulti(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      /* 按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

/** 空值判定（与共享包 isBlankValue 同口径，含空数组） */
export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** 字段是否必填：模型级 requiredWhen 优先，其次静态 required */
export function isFieldRequired(field: DataField, model?: Record<string, unknown>): boolean {
  if (field.requiredWhen && model) return !!field.requiredWhen(model);
  return !!field.required;
}

/** 字段是否可见：模型级 visibleWhen 优先 */
export function isFieldVisible(field: DataField, model?: Record<string, unknown>): boolean {
  if (field.visibleWhen && model) return !!field.visibleWhen(model);
  return true;
}

/**
 * 初始化新增表单模型：字段默认值优先，其余布尔字段固定为 false。
 *
 * 布尔字段若不初始化，界面显示为关闭而模型仍是 undefined，必填校验会把
 * “看起来已填的开关”拦下来。默认值来自后端字段元数据扩展属性 defaultValue。
 *
 * @param fields 新增表单字段
 * @param model 表单模型（直接写入）
 */
export function initializeAddForm(fields: DataField[], model: Record<string, unknown>): void {
  for (const field of fields) {
    const key = resolveModelKey(field, model);
    if (key in model) continue;
    const defaultValue = (field as DataField & { defaultValue?: unknown }).defaultValue;
    if (defaultValue !== undefined) model[key] = defaultValue;
    else if ((field.typeName ?? '').trim().toLowerCase() === 'boolean') model[key] = false;
  }
}

/**
 * 按字段类型归一化提交值。
 *
 * - 数值字段（含数值枚举 / 数值映射键）转 Number；
 * - 多选字段转逗号串；
 * - 布尔字段保持布尔；
 * - 空串保留（后端按可空处理）。
 *
 * @param field 字段元数据
 * @param value 表单值
 * @returns 提交值
 */
export function normalizeFieldValue(field: DataField, value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string' && value.trim() === '') return '';
  if (Array.isArray(value)) return value.map(String).join(',');

  // Cron 字段：星期缩写（MON 等）必须归一为数字，后端解析器不认英文
  if ((field.itemType ?? '').trim().toLowerCase() === 'cron') return normalizeCron(String(value));

  const widget = resolveWidget(field).widget;
  if (widget === 'lovMulti' || widget === 'checkbox') return splitMulti(value).join(',');
  if (widget === 'switch') return value === true || value === 'true' || value === 1 || value === '1';

  const type = (field.typeName ?? '').trim().toLowerCase();
  const dataSource = field.dataSource;
  let numeric = NUMERIC_TYPES.has(type);
  if (!numeric && dataSource && Object.keys(dataSource).length > 0) {
    // 数据源键全为数字时，后端按数值枚举解析
    numeric = Object.keys(dataSource).every((key) => /^-?\d+$/.test(key)) && !['string', 'boolean', 'datetime', 'guid'].includes(type);
  }
  if (!numeric && field.mapField && NUMERIC_TYPES.has((field.mapTypeName ?? '').toLowerCase())) numeric = true;
  if (numeric) {
    const n = Number(value);
    return Number.isNaN(n) ? value : n;
  }
  return typeof value === 'string' ? value.trim() : value;
}

/** 读取表单模型中的字段值（映射字段落到关联键） */
export function fieldFormValue(field: DataField, model: Record<string, unknown>): unknown {
  return model[resolveModelKey(field, model)];
}

/**
 * 构建提交数据：只包含表单字段。
 *
 * @param fields 表单字段
 * @param model 表单模型
 * @param pkField 主键字段名
 * @param isEdit 是否编辑（编辑时补齐主键）
 * @returns 提交数据
 */
export function buildSubmitData(
  fields: DataField[],
  model: Record<string, unknown>,
  pkField: string,
  isEdit: boolean,
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const field of fields) {
    const key = resolveModelKey(field, model);
    if (!(key in model)) continue;
    // 映射字段（RoleName → RoleId）提交关联键，后端按关联键落库
    const submitKey = field.mapField || field.name;
    const value = model[key];

    // 用户关联字段清空：空串不能提交给数值关联键（System.Text.Json 会拒绝 "" -> Int32）
    if (isUserField(field) && isBlank(value)) {
      // 配置页字段（virtual=true）由 ObjectController 整对象绑定，且 ConfigController 会把 nullable 一律置 true，
      // 不能据此提交 null；映射字段的 nullable 也是展示名可空性。两者都省略键（实体部分更新保留原值）
      if (!field.mapField && field.virtual !== true && field.nullable === true) data[submitKey] = null;
      // 映射字段的 nullable 是展示名可空性，关联键可空性未下发；省略键（后端部分更新保留原值），不推断 null
      continue;
    }

    data[submitKey] = normalizeFieldValue(field, value);
  }
  if (isEdit) {
    const pkKey = resolveModelKey({ name: pkField }, model);
    const pkValue = model[pkKey] ?? model[pkField] ?? model[pkField.toLowerCase()];
    if (pkValue !== undefined && pkValue !== null && data[pkField] === undefined) data[pkField] = pkValue;
  }
  return data;
}

const MAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^1[3-9]\d{9}$/;
const URL_PATTERN = /^(https?:\/\/|\/)\S+$/i;

/**
 * 表单校验。
 *
 * @param fields 表单字段
 * @param model 表单模型
 * @returns 字段错误列表；空数组表示通过
 */
export function validateFields(fields: DataField[], model: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = [];
  for (const field of fields) {
    if (!isFieldVisible(field, model)) continue;
    // Map 虚拟字段的 readOnly 描述展示名，数值关联键仍可编辑，不能据此跳过必填（后端 IsEditableFormField 同口径）
    const mapping = resolveWidget(field).widget;
    if ((field.readOnly === true && !field.mapField) || mapping === 'readonly') continue;
    const value = fieldFormValue(field, model);
    const label = field.displayName || field.name;

    if (isFieldRequired(field, model) && isBlank(value)) {
      errors.push({ field: field.name, message: t('form.required', label) });
      continue;
    }
    if (isBlank(value)) continue;

    const widget = resolveWidget(field).widget;
    const type = (field.typeName ?? '').toLowerCase();
    if (type === 'string' && field.length && field.length > 0) {
      const length = Array.isArray(value) ? value.join(',').length : String(value).length;
      if (field.length > 0 && length > field.length) {
        errors.push({ field: field.name, message: t('form.maxLength', label, field.length) });
        continue;
      }
    }
    if (widget === 'email' && !MAIL_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: t('form.invalid', label) });
      continue;
    }
    if (widget === 'phone' && !MOBILE_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: t('form.invalid', label) });
      continue;
    }
    if (widget === 'url' && !URL_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: t('form.invalidUrl', label) });
      continue;
    }
    if (widget === 'number' || widget === 'mapInput') {
      if (!Number.isFinite(Number(value))) {
        errors.push({ field: field.name, message: t('form.notNumber', label) });
        continue;
      }
    }
    if (widget === 'json') {
      try {
        JSON.parse(String(value));
      } catch {
        errors.push({ field: field.name, message: t('form.invalidJson', label) });
      }
    }
  }
  return errors;
}

/** 校验错误 → 单行提示 */
export function formatFieldErrors(errors: FieldError[]): string {
  return errors.map((item) => item.message).join(t('common.listSeparator'));
}

/**
 * 新增表单的查询参数预填（SPA-63r）。
 *
 * 从租户列表「成员管理」等入口进入时 URL 带 `?tenantId=`，页面 meta/菜单也可能带预设参数。
 * 只对新增生效、只填「尚未赋值」的表单字段：
 * - `preset` 默认值优先于 URL 与页面参数（已有值不覆盖）；
 * - 页面参数优先于 URL（页面级预设比临时链接更权威）；
 * - 数组取首项；空串 / null 不预填，避免把空条件写进模型；
 * - 只处理表单里真实存在的字段，防止无关 query 混入提交数据。
 *
 * @param fields 表单字段
 * @param model 表单模型（直接写入）
 * @param query 路由 query
 * @param params 页面预设参数
 * @param preset 呈现配置默认值
 * @returns 实际预填的字段名
 */
export function applyQueryDefaults(
  fields: DataField[],
  model: Record<string, unknown>,
  query: Record<string, unknown> | null | undefined,
  params: Record<string, unknown> | null | undefined,
  preset?: Record<string, unknown> | null,
): string[] {
  const sources: Array<Record<string, unknown>> = [params ?? {}, query ?? {}];
  const filled: string[] = [];
  for (const field of fields) {
    const key = resolveModelKey(field, model);
    // preset 已有默认值时不动：默认值比链接参数更贴近页面语义
    if (!isBlank(preset?.[field.name])) continue;
    if (key in model && !isBlank(model[key])) continue;

    let value: unknown;
    for (const source of sources) {
      // query/params 的键可能大小写不同，按字段名与映射键各试一次
      const hit = Object.keys(source).find(
        (name) =>
          name.toLowerCase() === field.name.toLowerCase() ||
          (!!field.mapField && name.toLowerCase() === field.mapField.toLowerCase()),
      );
      if (!hit) continue;
      const raw = source[hit];
      const first = Array.isArray(raw) ? raw[0] : raw;
      if (!isBlank(first)) {
        value = first;
        break;
      }
    }
    if (isBlank(value)) continue;
    model[key] = normalizeFieldValue(field, value);
    filled.push(field.name);
  }
  return filled;
}
