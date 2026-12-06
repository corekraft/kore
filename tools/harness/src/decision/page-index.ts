import { PAGE_CSP_TAG } from "./page-allow-list.js";

export interface OwnerItem {
  readonly number: number;
  readonly title: string;
}

const STYLE =
  'body{margin:0;background:#0f1115;color:#e8eaf0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif}main{max-width:860px;margin:0 auto;padding:32px 20px}a{color:#6ea8fe}li{margin:8px 0}.mute{color:#9aa3b2}';

function escape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function entry(item: OwnerItem, published: ReadonlySet<number>): string {
  const label = `#${item.number} · ${escape(item.title)}`;
  return published.has(item.number)
    ? `<li><a href="decisions/${item.number}.html">${label}</a></li>`
    : `<li>${label} (no page yet)</li>`;
}

export function renderIndex(
  items: readonly OwnerItem[],
  published: ReadonlySet<number>,
): string {
  const listed = [...items]
    .sort((a, b) => a.number - b.number)
    .map((item) => entry(item, published))
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${PAGE_CSP_TAG}<title>Kore · Owner decisions</title>
<style>${STYLE}</style></head>
<body><main><h1>Owner decisions</h1><p class="mute">One self-contained page per open item that needs the owner (ADR 0223). Each page carries its intent, diagrams, options and the exact reply to give.</p>
<ul id="pages">
${listed}
</ul></main></body></html>
`;
}
