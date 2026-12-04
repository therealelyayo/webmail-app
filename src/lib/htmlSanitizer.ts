/**
 * Safe HTML email sanitizer and sandboxed document builder.
 * Strips executable elements, inline event handlers, and unsafe URI schemes
 * before rendering inside an isolated <iframe sandbox="allow-popups allow-popups-to-escape-sandbox">.
 */

export interface SanitizeHtmlOptions {
  allowRemoteImages?: boolean;
}

const BLOCKED_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'meta',
  'base',
  'link',
  'svg',
  'math',
  'noscript',
  'template',
  'audio',
  'video',
  'source',
];

/**
 * Returns true if the input string appears to contain HTML markup.
 */
export function hasHtmlMarkup(input?: string): boolean {
  if (!input) return false;
  return /<(?:html|body|div|p|table|tr|td|span|a|img|br|h[1-6]|ul|ol|li|strong|em|b|i|blockquote|section|article|header|footer|style)(?:\s[^>]*)?\/?>/i.test(
    input
  );
}

/**
 * Strips dangerous CSS constructs (expressions, @import, javascript: URLs) inside <style> blocks.
 */
function sanitizeStyleBlock(css: string): string {
  return css
    .replace(/@import[\s\S]*?(?:;|$)/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/behavior\s*:[^;"]*/gi, '')
    .replace(/-moz-binding\s*:[^;"]*/gi, '')
    .replace(/url\s*\(\s*(['"]?)\s*(?:javascript|vbscript|data):[^)]*\)/gi, 'none');
}

/**
 * Sanitizes external email HTML by stripping active content, event handlers, and unsafe URLs.
 */
export function sanitizeEmailHtml(rawHtml: string, options: SanitizeHtmlOptions = {}): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  const allowRemoteImages = options.allowRemoteImages !== false;

  let html = rawHtml.slice(0, 250_000);

  // Remove HTML comments (can conceal conditional scripts or break parsers)
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // Strip blocked tags including their inner contents
  for (const tag of BLOCKED_TAGS) {
    const pairedRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    const singleRe = new RegExp(`<\\/?${tag}\\b[^>]*\\/?>`, 'gi');
    html = html.replace(pairedRe, '');
    html = html.replace(singleRe, '');
  }

  // Sanitize inline <style> blocks rather than permitting external @import or CSS expressions
  html = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
    const safeCss = sanitizeStyleBlock(css);
    return safeCss.trim() ? `<style>${safeCss}</style>` : '';
  });

  // Remove inline event handlers (onclick, onerror, onload, etc.) and srcdoc/formaction
  html = html.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s+(?:srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Neutralize unsafe URI schemes in href / src / poster / background
  html = html.replace(
    /\s(href|src|poster|background)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (match, attr: string, dQuoted?: string, sQuoted?: string, unquoted?: string) => {
      const val = (dQuoted ?? sQuoted ?? unquoted ?? '').trim();
      const normalized = val.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
      const attrLower = attr.toLowerCase();

      if (
        normalized.startsWith('javascript:') ||
        normalized.startsWith('vbscript:') ||
        normalized.startsWith('file:')
      ) {
        return attrLower === 'href' ? ' href="#"' : '';
      }

      if (normalized.startsWith('data:')) {
        const isSafeDataImage =
          attrLower === 'src' &&
          /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(normalized);
        if (!isSafeDataImage) {
          return '';
        }
      }

      if (attrLower === 'src' && !allowRemoteImages && /^https?:\/\//i.test(normalized)) {
        return ' data-blocked-src="1"';
      }

      return match;
    }
  );

  // Neutralize dangerous inline style="" expressions/javascript urls
  html = html.replace(
    /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, dQuoted?: string, sQuoted?: string) => {
      const val = dQuoted ?? sQuoted ?? '';
      const safe = sanitizeStyleBlock(val).replace(/"/g, '&quot;');
      return ` style="${safe}"`;
    }
  );

  // Ensure anchor tags open safely in a new browsing context
  html = html.replace(/<a\b([^>]*)>/gi, (_m, attrs: string) => {
    const cleaned = attrs
      .replace(/\s+target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+rel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<a${cleaned} target="_blank" rel="noopener noreferrer">`;
  });

  return html.trim();
}

/**
 * Wraps sanitized email HTML inside a complete, CSP-hardened HTML document
 * for rendering inside a sandboxed <iframe srcDoc> without script execution.
 */
export function buildSandboxedEmailDocument(
  sanitizedHtml: string,
  theme: 'light' | 'dark' = 'light'
): string {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0B0F17' : '#FFFFFF';
  const fg = isDark ? '#E2E8F0' : '#1E293B';
  const linkColor = isDark ? '#60A5FA' : '#1D4ED8';
  const borderColor = isDark ? '#1E293B' : '#E2E8F0';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; font-src https: data:;" />
  <style>
    :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
    html, body {
      margin: 0;
      padding: 0;
      background: ${bg};
      color: ${fg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.65;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }
    body { padding: 16px 20px 24px; }
    img { max-width: 100%; height: auto; border-radius: 6px; }
    a { color: ${linkColor}; }
    table { max-width: 100% !important; border-collapse: collapse; }
    blockquote {
      margin: 12px 0;
      padding: 4px 0 4px 12px;
      border-left: 3px solid ${borderColor};
      opacity: 0.88;
    }
    pre, code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      white-space: pre-wrap;
    }
    img[data-blocked-src="1"] {
      display: inline-block;
      min-width: 120px;
      min-height: 28px;
      background: ${isDark ? '#1E293B' : '#F1F5F9'};
      border: 1px dashed ${borderColor};
    }
  </style>
</head>
<body>${sanitizedHtml}</body>
</html>`;
}
