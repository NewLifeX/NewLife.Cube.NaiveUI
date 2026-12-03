/**
 * 极简 Markdown 渲染：仅覆盖常见语法，所有 HTML 先转义，避免预览引入脚本。
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 渲染 Markdown 为安全 HTML。
 *
 * 支持标题、粗体、斜体、行内代码、代码块、链接与换行；其它内容按纯文本输出。
 *
 * @param source Markdown 文本
 * @returns HTML 字符串
 */
export function renderMarkdown(source: unknown): string {
  if (source === null || source === undefined || source === '') return '';
  const text = escapeHtml(String(source));

  const codeBlocks: string[] = [];
  let html = text.replace(/```([\s\S]*?)```/g, (_match, code: string) => {
    const body = code.replace(/^\w*\n/, '').replace(/\n$/, '');
    const index = codeBlocks.push(`<pre><code>${body}</code></pre>`) - 1;
    return `\u0000CODE${index}\u0000`;
  });

  html = html
    .replace(/^######\s+(.*)$/gm, '<h6>$1</h6>')
    .replace(/^#####\s+(.*)$/gm, '<h5>$1</h5>')
    .replace(/^####\s+(.*)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.*)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.*)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.*)$/gm, '<h1>$1</h1>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br />');

  html = `<p>${html}</p>`;
  return html.replace(/\u0000CODE(\d+)\u0000/g, (_match, index: string) => codeBlocks[Number(index)] ?? '');
}
