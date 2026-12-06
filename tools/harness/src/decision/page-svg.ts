import type { Panel } from "./page-content-types.js";
import { escapeHtml } from "./page-escape.js";
import {
  layoutPanel,
  LINE_HEIGHT,
  type PlacedBox,
  type PlacedGroup,
  type Route,
} from "./page-layout.js";

const BASELINE = 12;
const PAD = 10;

function lines(
  className: string,
  x: number,
  y: number,
  rows: readonly string[],
  anchor = "",
): string {
  const spans = rows
    .map(
      (row, i) =>
        `<tspan x="${x}" dy="${i === 0 ? 0 : LINE_HEIGHT}">${escapeHtml(row)}</tspan>`,
    )
    .join("");
  return `<text class="${className}" x="${x}" y="${y}"${anchor}>${spans}</text>`;
}

function group(placed: PlacedGroup): string {
  return lines("group", placed.x, placed.y + BASELINE, placed.label);
}

function box(placed: PlacedBox): string {
  const top = placed.y + PAD + BASELINE - 2;
  const x = placed.x + PAD;
  return [
    `<rect class="box" x="${placed.x}" y="${placed.y}" width="${placed.w}" height="${placed.h}" rx="6"/>`,
    lines("title", x, top, placed.title),
    ...(placed.detail.length === 0
      ? []
      : [
          lines(
            "detail",
            x,
            top + placed.title.length * LINE_HEIGHT,
            placed.detail,
          ),
        ]),
  ].join("\n");
}

function route(placed: Route, id: string): string {
  const points = placed.points.map((p) => `${p.x},${p.y}`).join(" ");
  const arrow = `<polyline class="arrow" points="${points}" marker-end="url(#${id}-arrow)"/>`;
  const label = placed.label;
  return label === undefined
    ? arrow
    : `${arrow}\n${lines("link", label.x, label.y + BASELINE, label.lines, ' text-anchor="middle"')}`;
}

export function renderPanel(panel: Panel, id: string): string {
  const title = `<title id="${id}-title">${escapeHtml(panel.title)}</title>`;
  const drawn = layoutPanel(panel);
  return [
    `<svg class="panel" role="img" aria-labelledby="${id}-title" viewBox="0 0 ${drawn.width} ${drawn.height}" width="${drawn.width}">`,
    title,
    `<defs><marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>`,
    ...drawn.groups.map(group),
    ...drawn.boxes.map(box),
    ...drawn.routes.map((placed) => route(placed, id)),
    "</svg>",
  ].join("\n");
}
