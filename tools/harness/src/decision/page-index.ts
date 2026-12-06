import { escapeHtml } from "./page-escape.js";
import { pageHead } from "./page-shell.js";

export interface OwnerItem {
  readonly number: number;
  readonly title: string;
}

const STYLE =
  'body{margin:0;background:#0f1115;color:#e8eaf0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;overflow-wrap:anywhere}main{max-width:860px;margin:0 auto;padding:32px 20px}a{color:#6ea8fe}li{margin:8px 0}.mute{color:#9aa3b2}';

function entry(item: OwnerItem): string {
  return `<li><a href="decisions/${item.number}.html">#${item.number} · ${escapeHtml(item.title)}</a></li>`;
}

export function renderIndex(items: readonly OwnerItem[]): string {
  const listed = [...items]
    .sort((a, b) => a.number - b.number)
    .map(entry)
    .join("\n");
  return `${pageHead("Kore · Owner decisions", STYLE)}
<body><main><h1>Owner decisions</h1><p class="mute">One self-contained page per open issue that has a decision page (ADR 0223). Each page carries its intent, diagrams, options and the exact reply to give.</p>
<ul id="pages">
${listed}
</ul></main></body></html>
`;
}
