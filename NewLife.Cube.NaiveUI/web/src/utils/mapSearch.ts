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
  // 有取值来源（本地下拉 / 关联表信息）时不是「裸数值列」，交给对应的搜索控件
  if (field.dataSource && Object.keys(field.dataSource).length > 0) return false;
  if (readMapProvider(field)) return false;
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  // itemType=user 走专用用户检索，是否可见由后端下发决定，这里不按「裸数值列」隐藏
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
 * 实体列表候选地址（按后端真实路由依次尝试）。
 *
 * 实测后端：
 * - `/api/{entity}` 只有根控制器（如 `/api/Admin/User`）存在，`/api/Tenant` 直接 404；
 * - `/api/{entity}/Index` 被当成数据查询而 500（`要查看的数据[Index]不存在`）。
 * 因此实体按 `/api/Admin/{entity}` 优先；返回 404/500 时再退到不带 Area 的写法，
 * 两者都不可用就隐藏该搜索项（由调用方兜底）。
 *
 * @param entity 实体名（如 Tenant / Department）
 * @returns 候选地址列表，按优先级排列
 */
export function entitySearchUrls(entity: string): string[] {
  const name = (entity ?? '').replace(/^\/+/, '').trim();
  if (!name) return [];
  // 已带 Area 前缀（如 Admin/Tenant）时原样使用，避免拼成 /api/Admin/Admin/Tenant
  if (name.includes('/')) return [`/api/${name}`];
  return [`/api/Admin/${name}`, `/api/${name}`];
}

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
  | { kind: 'none' }
  | { kind: 'hidden' };

/**
 * 决定关联字段的搜索方式。
 *
 * 判定顺序：
 * 1. `itemType=user` 走专用用户检索（`/Cube/UserSearch`），不进关联表判定；
 * 2. 有关联表信息（`mapProvider`）：关联表不大且有 `dataSource` → 本地下拉，否则远程检索；
 * 3. 有 `mapField` 但没有候选来源，或裸数值列 → 按约定不渲染（`hidden`）；
 * 4. 其它字段与本模块无关（包括 `itemType=user` 的用户检索）→ `none`，交回既有分类。
 *
 * @param field 搜索字段
 * @returns 搜索方案
 */
export function resolveMapSearchPlan(field: SearchField): MapSearchPlan {
  if ((field.itemType ?? '').trim().toLowerCase() === 'user') return { kind: 'none' };

  const provider = readMapProvider(field);
  const hasSource = !!field.dataSource && Object.keys(field.dataSource).length > 0;
  if (provider) {
    // 关联表不大、后端已下发完整选项时走本地下拉；否则远程模糊检索
    if (hasSource) return { kind: 'select' };
    return { kind: 'remote', remote: (provider.entity ?? '').toLowerCase() === 'user' ? 'user' : 'entity', provider };
  }
  if (hasSource && readMapField(field)) return { kind: 'select' };
  // 有映射但没有候选来源 / 裸数值列：按约定不渲染该搜索项
  if (readMapField(field) || isPlainNumericSearch(field)) return { kind: 'hidden' };
  return { kind: 'none' };
}

/**
 * 关联字段远程检索的请求参数（URL 由 `entitySearchUrls` 按候选顺序给定）。
 *
 * 后端实体列表用 `q` 做关键字模糊匹配、`pageSize` 控制条数，这里固定取前 20 条，
 * 避免一次拉回整张关联表。
 *
 * @param plan 搜索方案
 * @param keyword 关键字（空串表示首屏推荐）
 * @returns 请求描述；非远程方案返回 null
 */
export function buildMapRemoteRequest(
  plan: MapSearchPlan,
  keyword: string,
): { url: string; urls: string[]; params: Record<string, unknown> } | null {
  if (plan.kind !== 'remote') return null;
  const key = (keyword ?? '').trim() || undefined;
  if (plan.remote === 'user') {
    return { url: '/Cube/UserSearch', urls: ['/Cube/UserSearch'], params: { key } };
  }
  const urls = entitySearchUrls(plan.provider.entity ?? '');
  return { url: urls[0] ?? '', urls, params: { q: key, pageSize: 20 } };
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

  // 关联键保持后端原始类型：整型键以数字提交，字符串键原样提交
  const numeric = typeof raw === 'number' || (typeof raw === 'string' && /^-?\d+$/.test(raw.trim()));
  return { value: numeric ? Number(raw) : (raw as string), label: String(label) };
}

/** 关联键提交值：整型键转数字，其它保持字符串。
 *
 * 只有「字段键本身是整型」（`mapField` 或字段自身 typeName 为数值）才转向量；
 * `itemType=user` 的虚拟字段在元数据里可能是 String，不能据此把数字键转成字符串。
 *
 * @param field 搜索字段
 * @param value 下拉选中的值
 * @returns 归一后的提交值；空值返回 undefined
 */
export function toMapSubmitValue(field: SearchField | null | undefined, value: unknown): number | string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const numeric =
    NUMERIC_TYPES.has((field?.mapTypeName ?? '').trim().toLowerCase()) ||
    NUMERIC_TYPES.has((field?.typeName ?? '').trim().toLowerCase()) ||
    (value as unknown) instanceof Number;
  if (numeric) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return value as number | string;
}

/**
 * 关联字段候选列表的归一化结果。
 *
 * `unavailable` 表示所有候选地址都不可用（404/500/网络错误），
 * 调用方应隐藏该搜索项，而不是让用户面对一个永远为空的输入框。
 */
export interface MapLookupResult {
  /** 归一后的候选 */
  options: Array<{ value: number | string; label: string }>;
  /** 是否所有候选地址都不可用 */
  unavailable: boolean;
  /** 实际命中的地址（调试与提示用） */
  url: string;
}

/**
 * 依次尝试候选地址，取第一个可用结果。
 *
 * `withSelected` 用于保留当前选中项，避免搜索结果里没有它时回显成编号。
 *
 * @param request `buildMapRemoteRequest` 的返回值
 * @param provider 关联表信息
 * @param get 请求函数（注入以便单测）
 * @param withSelected 结果补齐选中项的函数
 * @returns 归一化结果
 */
export async function resolveMapLookup(
  request: { urls: string[]; params: Record<string, unknown> },
  provider: MapProvider,
  get: (url: string, params: Record<string, unknown>) => Promise<unknown>,
  withSelected: (list: Array<{ value: number | string; label: string }>) => Array<{ value: number | string; label: string }> = (list) => list,
): Promise<MapLookupResult> {
  let lastUrl = '';
  for (const url of request.urls) {
    lastUrl = url;
    try {
      const body = await get(url, request.params);
      const data = (body as { data?: unknown } | null | undefined)?.data;
      const rows: Array<Record<string, unknown>> = Array.isArray(body)
        ? (body as Array<Record<string, unknown>>)
        : Array.isArray(data)
          ? (data as Array<Record<string, unknown>>)
          : [];
      const list = rows
        .map((row) => toMapOption(row, provider))
        .filter((item): item is { value: number | string; label: string } => item != null);
      return { options: withSelected(list), unavailable: false, url };
    } catch (error) {
      // 只对「地址不存在 / 服务端拒绝查询」换下一个候选；其它错误（401/403/网络）直接上抛
      const status = Number((error as { response?: { status?: number } })?.response?.status ?? 0);
      if (status === 404 || status === 500) continue;
      throw error;
    }
  }
  return { options: [], unavailable: true, url: lastUrl };
}
