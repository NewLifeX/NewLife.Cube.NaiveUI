import { describe, expect, it } from 'vitest';
import { looksLikeHtml, renderSafeContent, sanitizeHtml, textToSafeHtml } from '@/utils/sanitize';

describe('XSS 清理', () => {
  it('移除脚本、内联事件与危险协议', () => {
    const dirty = '<div onclick="alert(1)">hi<script>alert(2)</script><a href="javascript:alert(3)">x</a></div>';
    const clean = sanitizeHtml(dirty);
    expect(clean).not.toContain('script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
  });

  it('纯文本转义并保留换行', () => {
    expect(textToSafeHtml('<b>a</b>\nb')).toBe('&lt;b&gt;a&lt;/b&gt;<br />b');
  });

  it('自动识别 HTML 与纯文本', () => {
    expect(looksLikeHtml('<p>x</p>')).toBe(true);
    expect(looksLikeHtml('plain')).toBe(false);
    expect(renderSafeContent('<b>x</b>')).toContain('<b>x</b>');
    expect(renderSafeContent('a<b')).toBe('a&lt;b');
  });
});
