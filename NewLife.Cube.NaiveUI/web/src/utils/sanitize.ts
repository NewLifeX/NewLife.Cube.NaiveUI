/**
 * XSS 清理（J-04）。
 *
 * 通知正文、富文本摘要等来自后端的 HTML 在渲染前按白名单清理：
 * 移除脚本/样式/内联事件与危险协议，外链补 rel="noopener noreferrer"。
 * 无 DOM 环境（单元测试）时退化为正则清理，保证最小安全性。
 */
const ALLOWED_TAGS = new Set([
  'A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'P', 'BR', 'UL', 'OL', 'LI', 'CODE', 'PRE',
  'BLOCKQUOTE', 'SPAN', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'THEAD',
  'TBODY', 'TR', 'TH', 'TD', 'HR',
]);

const ALLOWED_ATTRS = new Set(['href', 'title', 'target', 'rel', 'class']);

const URL_ATTRIBUTE = /\s(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const URL_CONTROL = /[\u0000-\u0020\u007f-\u009f]/g;

/** 解码 URL 属性中的字符实体，避免实体或控制字符混淆危险协议 */
function decodeUrlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&(?:colon|tab|newline);/gi, (entity) =>
      entity.toLowerCase() === '&colon;' ? ':' : entity.toLowerCase() === '&tab;' ? '\t' : '\n',
    )
    .replace(/&amp;/gi, '&');
}

/** 去掉空白与控制字符后再判断危险协议（浏览器解析 href 时会忽略它们） */
function isDangerousUrl(value: string): boolean {
  const compact = decodeUrlEntities(value).replace(URL_CONTROL, '').toLowerCase();
  return compact.startsWith('data:') || /^(?:javascript|vbscript|file):/.test(compact);
}

/** 是否包含 HTML 标签 */
export function looksLikeHtml(content?: string | null): boolean {
  return !!content && /<\/?[a-z][\s\S]*>/i.test(content);
}

function sanitizeWithDom(input: string): string {
  const doc = new DOMParser().parseFromString(input, 'text/html');
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (!ALLOWED_TAGS.has(child.tagName)) {
        // 危险容器整段移除；普通未知标签保留文字
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'FORM'].includes(child.tagName)) {
          child.remove();
          continue;
        }
        const text = doc.createTextNode(child.textContent ?? '');
        child.replaceWith(text);
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        if (!ALLOWED_ATTRS.has(attr.name.toLowerCase()) || attr.name.toLowerCase().startsWith('on')) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (attr.name.toLowerCase() === 'href' && isDangerousUrl(attr.value)) child.removeAttribute('href');
      }
      if (child.tagName === 'A' && child.getAttribute('target') === '_blank') {
        child.setAttribute('rel', 'noopener noreferrer');
      }
      walk(child);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

function sanitizeWithRegex(input: string): string {
  return input
    .replace(/<(script|style|iframe|object|embed|link|meta|form)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|embed|link|meta|form)[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(URL_ATTRIBUTE, (match, _name: string, doubleQuoted?: string, singleQuoted?: string, bare?: string) =>
      isDangerousUrl(doubleQuoted ?? singleQuoted ?? bare ?? '') ? '' : match,
    )
    .replace(/<a\s+([^>]*target=["']?_blank["']?[^>]*)>/gi, (match, attrs: string) =>
      /rel=/i.test(attrs) ? match : `<a ${attrs} rel="noopener noreferrer">`,
    );
}

/**
 * 清理 HTML 字符串。
 *
 * @param input 原始 HTML
 * @returns 安全 HTML；空值返回空串
 */
export function sanitizeHtml(input?: string | null): string {
  const text = input ?? '';
  if (!text) return '';
  try {
    if (typeof DOMParser !== 'undefined') return sanitizeWithDom(text);
  } catch {
    /* 回退正则 */
  }
  return sanitizeWithRegex(text);
}

/**
 * 纯文本转安全 HTML（保留换行）。
 *
 * @param input 纯文本
 * @returns 转义后的 HTML
 */
export function textToSafeHtml(input?: string | null): string {
  const text = input ?? '';
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\r?\n/g, '<br />');
}

/**
 * 自动识别 HTML / 纯文本并输出安全 HTML。
 *
 * @param content 消息正文
 * @returns 可安全 v-html 的字符串
 */
export function renderSafeContent(content?: string | null): string {
  return looksLikeHtml(content) ? sanitizeHtml(content) : textToSafeHtml(content);
}
