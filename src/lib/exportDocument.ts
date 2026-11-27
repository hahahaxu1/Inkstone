import DOMPurify from 'dompurify';
import { renderMarkdownDocument } from '../editor/markdown';

export const exportDocumentStyles = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #f7f4ed; color: #23221f; }
.inkstone-export { width: min(820px, calc(100% - 64px)); margin: 0 auto; padding: 64px 0 96px; font-family: "Iowan Old Style", "Palatino Linotype", "Noto Serif CJK SC", Georgia, serif; font-size: 17px; line-height: 1.78; }
.inkstone-export h1, .inkstone-export h2, .inkstone-export h3, .inkstone-export h4, .inkstone-export h5, .inkstone-export h6 { font-family: "Segoe UI Variable", "Segoe UI", sans-serif; line-height: 1.25; margin: 1.8em 0 .7em; }
.inkstone-export h1 { font-size: 2.15em; letter-spacing: -.025em; }
.inkstone-export h2 { font-size: 1.55em; }
.inkstone-export h3 { font-size: 1.25em; }
.inkstone-export p, .inkstone-export ul, .inkstone-export ol, .inkstone-export blockquote, .inkstone-export pre, .inkstone-export table { margin: .9em 0; }
.inkstone-export a { color: #586f63; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.inkstone-export blockquote { margin-left: 0; padding: .25em 0 .25em 1.25em; border-left: 3px solid #9db8a9; color: #58655e; }
.inkstone-export code { font-family: "Cascadia Mono", "JetBrains Mono", Consolas, monospace; font-size: .88em; background: #ece8df; padding: .16em .35em; border-radius: 4px; }
.inkstone-export pre { overflow: auto; padding: 18px 20px; background: #242520; color: #eae5da; border-radius: 6px; }
.inkstone-export pre code { padding: 0; background: none; color: inherit; }
.inkstone-export img, .inkstone-export svg { max-width: 100%; height: auto; }
.inkstone-export table { width: 100%; border-collapse: collapse; }
.inkstone-export th, .inkstone-export td { border: 1px solid #d7d1c5; padding: 9px 12px; text-align: left; vertical-align: top; }
.inkstone-export th { background: #ece8df; font-family: "Segoe UI Variable", "Segoe UI", sans-serif; }
.inkstone-export hr { border: 0; border-top: 1px solid #d7d1c5; margin: 2em 0; }
.inkstone-export mark { background: #f3e3ad; }
.inkstone-export .task-list-item { list-style: none; }
.inkstone-export .task-list-item input { margin-right: .55em; }
@media print { body { background: white; } .inkstone-export { width: auto; max-width: none; padding: 0; } a { color: inherit; } }
`;

export function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function sanitizedMarkdownHtml(markdown: string): string {
  const rendered = renderMarkdownDocument(markdown);
  return DOMPurify.sanitize(rendered, {
    FORBID_TAGS: ['script', 'object', 'embed', 'form', 'base', 'meta'],
    FORBID_ATTR: ['srcdoc', 'onerror', 'onload', 'onclick', 'onmouseover'],
    ADD_ATTR: ['allowfullscreen', 'frameborder']
  });
}

export function buildStandaloneHtml(title: string, bodyHtml: string, includeStyles = true): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${includeStyles ? `<style>${exportDocumentStyles}</style>` : ''}
</head>
<body>
<main class="inkstone-export">
${bodyHtml}
</main>
</body>
</html>`;
}

export async function printDocumentHtml(title: string, bodyHtml: string): Promise<void> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.opacity = '0';
  iframe.srcdoc = buildStandaloneHtml(title, bodyHtml, true);
  document.body.appendChild(iframe);
  await new Promise<void>((resolve) => {
    iframe.addEventListener('load', () => resolve(), { once: true });
  });
  try {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  } finally {
    window.setTimeout(() => iframe.remove(), 60_000);
  }
}
