import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => ({
  default: { client: { get } },
  api: { client: { get } },
}));

import { useAppStore } from '@/stores/app';
import { normalizeDefaultTheme } from '@/utils/theme';

const THEME_KEY = 'cube.naive.theme';

function installStorage(entries: Record<string, string> = {}, prefersDark = false) {
  const store = new Map(Object.entries(entries));
  const attrs = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
  };
  const documentElement = {
    style: {} as Record<string, string>,
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
    },
  };
  vi.stubGlobal('window', {
    localStorage,
    matchMedia: vi.fn(() => ({ matches: prefersDark, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  });
  vi.stubGlobal('document', { documentElement });
  return { localStorage, attrs };
}

describe('NaiveUI 皮肤默认主题设置', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    get.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('归一化后端主题值，system 映射为 auto，非法值忽略', () => {
    expect(normalizeDefaultTheme('system')).toBe('auto');
    expect(normalizeDefaultTheme('DARK')).toBe('dark');
    expect(normalizeDefaultTheme(' light ')).toBe('light');
    expect(normalizeDefaultTheme('auto')).toBe('auto');
    expect(normalizeDefaultTheme('unknown')).toBeNull();
    expect(normalizeDefaultTheme(undefined)).toBeNull();
  });

  it('用户未选择主题时应用站点默认主题且不写入本地偏好', async () => {
    const { localStorage, attrs } = installStorage();
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();
    await store.fetchSkinSetting();

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/api/Admin/NaiveUI');
    expect(store.themeMode).toBe('dark');
    expect(store.darkMode).toBe(true);
    expect(attrs.get('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('system 映射为跟随系统，并按系统偏好进入深色模式', async () => {
    const { localStorage, attrs } = installStorage({}, true);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'SYSTEM' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe('auto');
    expect(store.darkMode).toBe(true);
    expect(attrs.get('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it.each(['light', 'dark', 'auto'])('用户已主动保存主题偏好 %s 时不被站点默认值覆盖', async (saved) => {
    const { localStorage } = installStorage({ [THEME_KEY]: saved });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: saved === 'dark' ? 'light' : 'dark' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe(saved);
    expect(store.darkMode).toBe(saved === 'dark');
    expect(localStorage.getItem(THEME_KEY)).toBe(saved);
  });

  it('兼容直接返回配置对象与 PascalCase 字段', async () => {
    installStorage();
    get.mockResolvedValue({ data: { DefaultTheme: 'light' } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe('light');
    expect(store.darkMode).toBe(false);
  });

  it('读取设置失败不抛出，保持原主题', async () => {
    const { localStorage } = installStorage({ [THEME_KEY]: 'dark' });
    get.mockRejectedValue(new Error('network'));
    const store = useAppStore();

    await expect(store.fetchSkinSetting()).resolves.toBeUndefined();
    expect(store.themeMode).toBe('dark');
    expect(store.darkMode).toBe(true);
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  it('手动切换主题仍写入本地偏好', async () => {
    const { localStorage } = installStorage();
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    const store = useAppStore();
    await store.fetchSkinSetting();

    store.setThemeMode('light');

    expect(store.themeMode).toBe('light');
    expect(store.darkMode).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });
});
