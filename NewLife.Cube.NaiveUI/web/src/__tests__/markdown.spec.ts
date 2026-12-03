import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/utils/markdown';

describe('renderMarkdown', () => {
  it('空值返回空串', () => {
    expect(renderMarkdown(null)).toBe('');
    expect(renderMarkdown(undefined)).toBe('');
    expect(renderMarkdown('')).toBe('');
  });

  it('渲染标题、粗体、斜体与行内代码', () => {
    const html = renderMarkdown('# 标题\n\n**粗体** 与 *斜体* 与 `code`');
    expect(html).toContain('<h1>标题</h1>');
    expect(html).toContain('<strong>粗体</strong>');
    expect(html).toContain('<em>斜体</em>');
    expect(html).toContain('<code>code</code>');
  });

  it('代码块内容不再参与行内语法替换', () => {
    const html = renderMarkdown('```js\nconst a = `x`;\n```');
    expect(html).toContain('<pre><code>const a = `x`;</code></pre>');
    expect(html).not.toContain('<code>x</code>');
  });

  it('转义 HTML 标签，避免注入脚本', () => {
    const html = renderMarkdown('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('仅为 http/https 链接生成锚点', () => {
    expect(renderMarkdown('[官网](https://newlifex.com)')).toContain('href="https://newlifex.com"');
    expect(renderMarkdown('[危险](javascript:alert(1))')).not.toContain('<a ');
  });

  it('段落与换行转成 p / br', () => {
    const html = renderMarkdown('第一行\n第二行\n\n第二段');
    expect(html.startsWith('<p>')).toBe(true);
    expect(html).toContain('第一行<br />第二行');
    expect(html).toContain('</p><p>');
  });
});
