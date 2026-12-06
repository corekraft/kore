import { escapeHtml } from "./page-escape.js";
import { pageHead } from "./page-shell.js";

export interface OwnerItem {
  readonly number: number;
  readonly title: string;
}

const STYLE =
  'body{margin:0;background:#0f1115;color:#e8eaf0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;overflow-wrap:anywhere}main{max-width:860px;margin:0 auto;padding:32px 20px}a{color:#6ea8fe}li{margin:8px 0}.mute{color:#9aa3b2}';

function entry(item: OwnerItem, published: ReadonlySet<number>): string {
  const label = `#${item.number} · ${escapeHtml(item.title)}`;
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
  return `${pageHead("Kore · Owner decisions", STYLE)}
<body><main><h1>Owner decisions</h1><p class="mute">One self-contained page per open item that needs the owner (ADR 0223). Each page carries its intent, diagrams, options and the exact reply to give.</p>
<ul id="pages">
${listed}
</ul></main></body></html>
`;
}
