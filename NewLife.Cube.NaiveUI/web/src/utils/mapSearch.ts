/**
 * 关联字段远程模糊搜索的取值归一（SPA-20r）。
 *
 * 外键搜索项不得退化成「最小值/最大值」数字区间：
 * - 关联表小、后端下发了 `dataSource` → 下拉本地选项；
 * - 关联表大、只有 `mapProvider` → 远程模糊搜索，提交关联键；
 * - 既无 `dataSource` 也无映射的纯数值列 → 不渲染该搜索项。
 * 这里放纯函数，供搜索控件与单测复用。
 */
import type { DataField } from '@newlifex/cube';

/** 后端 `/meta.search` 下发的 `mapProvider`（关联表信息） */
export interface MapProvider {
  /** 实体名，如 User / Tenant / Department */
  entity?: string;
  /** 关联键字段名 */
  key?: string;
  /** 关联表主显示字段名 */
  display?: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
}

/** 带扩展元数据的搜索字段（共享包类型暂未声明这些键） */
export type SearchField = DataField & {
  /** 关联表信息 */
  mapProvider?: MapProvider;
  /** 映射键的 CLR 类型名 */
  mapTypeName?: string;
  /** 列最小宽度（列表字段） */
  minWidth?: number;
  /** 列最大宽度（列表字段） */
  columnMaxWidth?: number;
};

const NUMERIC_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float',
]);

/** 显式声明数值控件的 ItemType：这类列需要区间/数值输入，不能当作「纯数值列」隐藏 */
const NUMERIC_ITEM_TYPES = new Set(['number', 'money', 'percent', 'percentage', 'gmk', 'decimal']);

/** 大小写容错读取：先精确命中，再按忽略大小写匹配（后端可能返回 PascalCase 或 camelCase） */
function pick<T>(source: Record<string, unknown>, name: string): T | undefined {
  if (name in source) return source[name] as T;
  const lower = name.toLowerCase();
  for (const key of Object.keys(source)) {
    if (key.toLowerCase() === lower) return source[key] as T;
  }
  return undefined;
}

/**
 * 读取关联表信息，兼容 `mapProvider` / `MapProvider`。
 *
 * @param field 搜索字段
 * @returns 关联表信息；未下发时返回 undefined
 */
export function readMapProvider(field: SearchField): MapProvider | undefined {
  const raw = pick<Record<string, unknown>>(field as unknown as Record<string, unknown>, 'mapProvider');
  if (!raw || typeof raw !== 'object') return undefined;
  const entity = pick<string>(raw, 'entity');
  if (!entity) return undefined;
  return {
    entity: String(entity),
    key: pick<string>(raw, 'key') ?? pick<string>(raw, 'Key') ?? 'Id',
    display: pick<string>(raw, 'display') ?? pick<string>(raw, 'Display') ?? 'Name',
    table: pick<string>(raw, 'table') ?? undefined,
  };
}

/**
 * 读取映射字段名（`mapField` / `MapField`）。
 *
 * @param field 搜索字段
 * @returns 关联键字段名；无映射时返回空串
 */
export function readMapField(field: SearchField): string {
  return String(pick<string>(field as unknown as Record<string, unknown>, 'mapField') ?? '');
}

/** 是否有关联表信息 */
export function hasMapProvider(field: SearchField): boolean {
  return !!readMapProvider(field);
}

/**
 * 搜索项是否属于「关联键」。判定条件：带 `mapField` 或 `mapProvider`，
 * 或字段名指向 `xxxId` 且类型为数值（后端 Map 字段最外层用展示名，键在 mapField）。
 *
 * @param field 搜索字段
 * @returns 是否关联键
 */
export function isMapKeyField(field: SearchField): boolean {
  if (readMapField(field)) return true;
  if (readMapProvider(field)) return true;
  return false;
}

/**
 * 纯数值列（无数据源、无映射）：区间查询对运维无意义，按约定不渲染搜索项。
 *
 * @param field 搜索字段
 * @returns 是否应隐藏该搜索项
 */
export function isPlainNumericSearch(field: SearchField): boolean {
  if (field.lovCode) return false;
  if (field.dataSource && Object.keys(field.dataSource).length > 0) return false;
  if (isMapKeyField(field)) return false;
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  if (['user', 'area', 'area1', 'area2', 'area3', 'area4'].includes(itemType)) return false;
  if (itemType.startsWith('area') || itemType.startsWith('timespan')) return false;
  // 显式声明为数值控件的列（number/money/percent/gmk）已由调用方处理成区间/数值输入，
  // 这里只拦「裸数值列」：没有 itemType 提示、没有数据源、没有映射。
  if (NUMERIC_ITEM_TYPES.has(itemType)) return false;
  const typeName = (field.typeName ?? '').trim().toLowerCase();
  return NUMERIC_TYPES.has(typeName);
}

/** 关联字段远程搜索的数据来源类型 */
export type MapRemoteKind = 'user' | 'entity';

/**
 * 关联字段的远程搜索方案。
 *
 * - `hasDataSource`：关联表不大，后端已下发完整选项 → 交给本地下拉；
 * - `user`：用户表按 `/Cube/UserSearch?key=` 检索；
 * - `entity`：其它实体按 `/api/{entity}?q=` 取前 20 条；
 * - `hidden`：无来源可查（或纯数值列），不渲染。
 */
export type MapSearchPlan =
  | { kind: 'select' }
  | { kind: 'remote'; remote: MapRemoteKind; provider: MapProvider }
  | { kind: 'hidden' };

/**
 * 决定关联字段的搜索方式。
 *
 * @param field 搜索字段
 * @returns 搜索方案
 */
export function resolveMapSearchPlan(field: SearchField): MapSearchPlan {
  const hasSource = !!field.dataSource && Object.keys(field.dataSource).length > 0;
  // 有本地数据源优先，避免大表也走远程；用户实体即使有数据源也按远程处理，避免一次性下发全量用户
  const provider = readMapProvider(field);
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  if (itemType === 'user') return { kind: 'remote', remote: 'user', provider: provider ?? { entity: 'User', key: 'Id', display: 'Name' } };
  if (hasSource) return { kind: 'select' };
  if (provider) {
    const isUser = (provider.entity ?? '').toLowerCase() === 'user';
    return { kind: 'remote', remote: isUser ? 'user' : 'entity', provider };
  }
  if (isPlainNumericSearch(field)) return { kind: 'hidden' };
  return { kind: 'select' };
}

/** 关联字段远程检索的接口地址与参数。
 *
 * 后端 `/api/{entity}` 列表查询用 `q` 做关键字模糊匹配、`pageSize` 控制条数，
 * 这里固定取前 20 条，避免一次拉回整张关联表。
 *
 * @param plan 搜索方案
 * @param keyword 关键字（空串表示首屏推荐）
 * @returns 请求描述；非远程方案返回 null
 */
export function buildMapRemoteRequest(
  plan: MapSearchPlan,
  keyword: string,
): { url: string; params: Record<string, unknown> } | null {
  if (plan.kind !== 'remote') return null;
  const key = (keyword ?? '').trim() || undefined;
  if (plan.remote === 'user') {
    return { url: '/Cube/UserSearch', params: { key } };
  }
  const entity = (plan.provider.entity ?? '').replace(/^\/+/, '');
  return { url: `/api/${entity}`, params: { q: key, pageSize: 20 } };
}

/**
 * 把关联表行映射成下拉选项。
 *
 * @param row 关联表行
 * @param provider 关联表信息
 * @returns 选项；缺少关联键时返回 null
 */
export function toMapOption(
  row: Record<string, unknown>,
  provider: MapProvider,
): { value: number | string; label: string } | null {
  const keyName = provider.key || 'Id';
  const raw = pick<unknown>(row, keyName) ?? pick<unknown>(row, 'id');
  if (raw === undefined || raw === null || raw === '') return null;

  const displayName = provider.display || 'Name';
  const label =
    (pick<string>(row, displayName) as string | undefined) ||
    (pick<string>(row, 'displayName') as string | undefined) ||
    (pick<string>(row, 'name') as string | undefined) ||
    String(raw);

  return { value: raw as number | string, label: String(label) };
}

/**
 * 关联键提交值：整型键转数字，其它保持字符串。
 *
 * @param value 下拉选中的值
 * @returns 归一后的提交值；空值返回 undefined
 */
export function toMapSubmitValue(value: unknown): number | string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && String(value).trim() !== '' ? number : (value as string);
}
