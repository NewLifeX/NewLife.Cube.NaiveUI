import { describe, expect, it } from 'vitest';
import { isExternalUrl, normalizeMenuUrl, resolveMenuTarget } from '@/utils/menuTarget';

describe('菜单目标解析', () => {
  it('识别完整站外地址与协议相对地址', () => {
    expect(isExternalUrl('https://newlifex.com/cube')).toBe(true);
    expect(isExternalUrl('//cdn.example.com/a')).toBe(true);
    expect(isExternalUrl('/Admin/User')).toBe(false);
  });

  it('归一历史前缀、缺省前导斜杠并保留查询与哈希', () => {
    expect(normalizeMenuUrl('~/Admin/User')).toBe('/Admin/User');
    expect(normalizeMenuUrl('/~/Admin/Log?x=1#top')).toBe('/Admin/Log?x=1#top');
    expect(normalizeMenuUrl('Admin/User')).toBe('/Admin/User');
  });

  it('newWindow 优先，其次是站外整页跳转，其余走 SPA 路由', () => {
    expect(resolveMenuTarget('/Admin/User', true)).toEqual({ kind: 'newWindow', url: '/Admin/User' });
    expect(resolveMenuTarget('https://newlifex.com', false)).toEqual({
      kind: 'external',
      url: 'https://newlifex.com',
    });
    expect(resolveMenuTarget('~/Admin/User?tab=1', false)).toEqual({
      kind: 'route',
      url: '/Admin/User?tab=1',
    });
    expect(resolveMenuTarget('', false)).toEqual({ kind: 'none', url: '' });
  });
});
