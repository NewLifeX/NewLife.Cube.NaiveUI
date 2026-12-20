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

  it('移除实体与控制字符混淆的危险协议，保留普通外链', () => {
    const dirty = [
      '<a href="java&#x09;script:alert(1)">a</a>',
      '<a href="java&#10;script:alert(2)">b</a>',
      '<a href="java&Tab;script&colon;alert(3)">c</a>',
      '<a href="data:text/html,alert(4)">d</a>',
    ].join('');
    const clean = sanitizeHtml(dirty);
    expect(clean).not.toContain('href');
    expect(clean).toContain('a');
    expect(clean).toContain('d');
    expect(sanitizeHtml('<a href="https://example.com/a?b=1">ok</a>')).toContain(
      'href="https://example.com/a?b=1"',
    );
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
