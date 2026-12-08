import type {
  Diagram,
  Bill,
  Finding,
  Option,
  PageContent,
  Reference,
} from "./page-shape.js";
import { escapeHtml as e } from "./page-escape.js";
import { pageHead } from "./page-shell.js";
import { renderPanel } from "./page-svg.js";

const ISSUES = "https://github.com/corekraft/kore/issues";

const STYLE = [
  ":root{--bg:#fff;--fg:#1b1f24;--mute:#59636e;--card:#f6f8fa;--line:#d0d7de;--link:#0969da;--ok:#1a7f37;--warn:#915800;--bad:#b3262e}",
  "@media (prefers-color-scheme: dark){:root{--bg:#0f1115;--fg:#e8eaf0;--mute:#9aa3b2;--card:#171a21;--line:#2b3140;--link:#6ea8fe;--ok:#3fb950;--warn:#f5b04a;--bad:#ff7b80}}",
  "*{box-sizing:border-box}",
  'body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;overflow-wrap:anywhere}',
  "main{max-width:900px;margin:0 auto;padding:24px 16px}",
  "a{color:var(--link)}",
  "h1{font-size:1.6rem;line-height:1.25}",
  "h2{margin-top:2rem;padding-bottom:.3rem;border-bottom:1px solid var(--line)}",
  ".summary,.option,.finding{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:4px 16px;margin:12px 0}",
  ".option.recommended{border-color:var(--ok)}",
  ".tag,.badge{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:0 .6em;font-size:.8rem}",
  ".tag,.badge.pass{border-color:var(--ok);color:var(--ok)}",
  ".badge.work-needed{border-color:var(--warn);color:var(--warn)}",
  ".badge.fail{border-color:var(--bad);color:var(--bad)}",
  "table{width:100%;border-collapse:collapse}",
  "th,td{border-bottom:1px solid var(--line);padding:8px 10px 8px 0;text-align:left;vertical-align:top}",
  "th{color:var(--mute)}",
  ".mute{color:var(--mute)}",
  ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;margin:12px 0}",
  ".grid .card{padding:12px 16px}",
  ".grid h3{margin:4px 0}",
  "svg{max-width:100%;height:auto;display:block}",
  "pre{white-space:pre-wrap;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px}",
  ".panel text{fill:var(--fg);font:14px sans-serif}",
  ".panel .title,.panel .group{font-weight:600}",
  ".panel .detail,.panel .group,.panel .link{fill:var(--mute)}",
  ".panel .box{fill:var(--bg);stroke:var(--line);stroke-width:1.5}",
  ".panel .frame{fill:none;stroke:var(--mute);stroke-width:1.5;stroke-dasharray:6 5}",
  ".panel .arrow{stroke:var(--mute);stroke-width:2}",
  ".panel marker path{fill:var(--mute)}",
].join("");

const list = (items: readonly string[]): string =>
  `<ul>${items.map((item) => `<li>${e(item)}</li>`).join("")}</ul>`;

const link = (reference: Reference): string =>
  `<a href="${e(new URL(reference.url).href)}" rel="noopener noreferrer">${e(reference.label)}</a>`;

const section = (heading: string, body: string): string =>
  `<section>\n<h2>${heading}</h2>\n${body}\n</section>`;

function card(heading: string, panel: Diagram["today"], id: string): string {
  const caption =
    panel.caption === undefined
      ? ""
      : `\n<p class="mute">${e(panel.caption)}</p>`;
  return `<div class="card">\n<h3>${heading}</h3>\n<p class="mute">${e(panel.title)}</p>\n${renderPanel(panel, id)}${caption}\n</div>`;
}

function diagram(entry: Diagram, index: number): string {
  const id = `d${index + 1}`;
  return `<div class="grid">\n${card("Today", entry.today, `${id}-today`)}\n${card("After the decision", entry.after, `${id}-after`)}\n</div>`;
}

function finding(entry: Finding): string {
  const settledBy =
    entry.settledBy === undefined
      ? ""
      : `\n<p>Settled by: ${link(entry.settledBy)}</p>`;
  return `<article class="finding">\n<h3>${e(entry.check)}</h3>\n<p><span class="badge ${e(entry.result)}">${e(entry.result.replace("-", " "))}</span> ${e(entry.finding)}</p>${settledBy}\n<p class="mute">Source: ${link(entry.source)} · ${e(entry.date)}</p>\n</article>`;
}

function bill(entry: Bill): string {
  const cells = (tag: string, row: readonly string[]): string =>
    `<tr>${row.map((cell) => `<${tag}>${e(cell)}</${tag}>`).join("")}</tr>`;
  const note =
    entry.note === undefined ? "" : `\n<p class="mute">${e(entry.note)}</p>`;
  return `<table>\n<thead>${cells("th", entry.columns)}</thead>\n<tbody>${entry.rows.map((row) => cells("td", row)).join("")}</tbody>\n</table>${note}`;
}

function option(entry: Option): string {
  const tag = entry.recommended ? ' <span class="tag">recommended</span>' : "";
  return `<article class="option${entry.recommended ? " recommended" : ""}">\n<h3>${e(entry.name)}${tag}</h3>\n<p>${e(entry.summary)}</p>\n<p><strong>Gains</strong></p>\n${list(entry.gains)}\n<p><strong>Costs</strong></p>\n${list(entry.costs)}\n<p><strong>Undo:</strong> ${e(entry.undo)}</p>\n</article>`;
}

function why(content: PageContent): string {
  const losses = content.why.losses
    .map(
      (loss) =>
        `<li><strong>${e(loss.option)}</strong>: ${e(loss.reason)}</li>`,
    )
    .join("");
  return `${list(content.why.reasons)}\n<p><strong>Why the others lose</strong></p>\n<ul>${losses}</ul>`;
}

export function renderPage(
  content: PageContent,
  issue: string,
  editedAt?: string,
): string {
  const issueUrl = `${ISSUES}/${issue}`;
  const issueLink = link({ label: `Issue #${issue}`, url: issueUrl });
  const sections = [
    section("Intent", content.intent.map((p) => `<p>${e(p)}</p>`).join("\n")),
    section("Diagrams", content.diagrams.map(diagram).join("\n")),
    section("Research results", content.research.map(finding).join("\n")),
    ...(content.bill === undefined
      ? []
      : [section("What the bill would be", bill(content.bill))]),
    section("Your options", content.options.map(option).join("\n")),
    section("Why this recommendation", why(content)),
    section(
      "How to answer",
      `<p>Reply on the issue with exactly this line for the option you choose.</p>\n${content.options
        .map(
          (o) => `<h3>${e(o.name)}</h3>\n<pre><code>${e(o.reply)}</code></pre>`,
        )
        .join("\n")}`,
    ),
    section(
      "What you do after a yes",
      `<ol>${content.ownerSteps.map((step) => `<li>${e(step)}</li>`).join("")}</ol>`,
    ),
    ...(content.notAsked === undefined
      ? []
      : [section("What you are not asked", list(content.notAsked))]),
    section(
      "Evidence",
      `<ul><li>${issueLink}</li>${content.evidence.map((r) => `<li>${link(r)}</li>`).join("")}</ul>`,
    ),
  ];
  const edited =
    editedAt === undefined
      ? ""
      : `<meta name="body-edited" content="${e(editedAt)}">`;
  return `${pageHead(content.title, STYLE, edited)}
<body><main>
<h1>${e(content.title)}</h1>
<div class="summary">
<p><strong>In one line:</strong> ${e(content.question)}</p>
<p><strong>Recommendation:</strong> ${e(content.recommendation)}</p>
<p><strong>What it costs you:</strong> ${e(content.cost)}</p>
<p class="mute">${issueLink}</p>
</div>
${sections.join("\n")}
</main></body></html>
`;
}
