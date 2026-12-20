import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => ({
  default: { client: { get, post: vi.fn() } },
  api: { client: { get, post: vi.fn() } },
}));

import { notifyApi } from '@/utils/notify';

beforeEach(() => {
  get.mockReset();
});

describe('通知 API', () => {
  it('取最新编号时查第一页第一条，作为实时流/轮询的初始游标', async () => {
    get.mockResolvedValueOnce({
      data: {
        code: 0,
        data: {
          pageIndex: 1,
          pageSize: 1,
          totalCount: 5,
          items: [{ Id: '9007199254740993', Title: '最新消息', Read: false }],
        },
      },
    });
    await expect(notifyApi.latestId()).resolves.toBe('9007199254740993');
    expect(get).toHaveBeenCalledWith('/Notify/List', { params: { pageIndex: 1, pageSize: 1 } });
  });

  it('没有消息时最新编号为 0', async () => {
    get.mockResolvedValueOnce({ data: { code: 0, data: { items: [] } } });
    await expect(notifyApi.latestId()).resolves.toBe('0');
  });

  it('增量接口始终显式携带当前游标', async () => {
    get.mockResolvedValueOnce({ data: { code: 0, data: [{ id: 2, read: false }] } });
    const list = await notifyApi.incremental('1');
    expect(list.map((item) => item.id)).toEqual(['2']);
    expect(get).toHaveBeenCalledWith('/Notify/Incremental', { params: { lastId: '1', size: 20 } });
  });

  it('偏好渠道兼容后端数组与逗号分隔字符串', async () => {
    get.mockResolvedValueOnce({
      data: {
        code: 0,
        data: [
          { category: 'System', channels: ['InApp', 'Mail'] },
          { Category: 'Task', Channels: 'Sms, AppPush' },
        ],
      },
    });
    await expect(notifyApi.preferences()).resolves.toEqual([
      { category: 'System', channels: ['InApp', 'Mail'] },
      { category: 'Task', channels: ['Sms', 'AppPush'] },
    ]);
  });
});
