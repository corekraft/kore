import type { Panel } from "./page-content-types.js";
import { escapeHtml } from "./page-escape.js";
import {
  layoutPanel,
  LINE_HEIGHT,
  type PlacedArrow,
  type PlacedBox,
  type PlacedFrame,
  type PlacedText,
} from "./page-layout.js";

const BASELINE = 12;
const PAD = 10;

function lines(
  className: string,
  x: number,
  y: number,
  rows: readonly string[],
): string {
  const spans = rows
    .map(
      (row, i) =>
        `<tspan x="${x}" dy="${i === 0 ? 0 : LINE_HEIGHT}">${escapeHtml(row)}</tspan>`,
    )
    .join("");
  return `<text class="${className}" x="${x}" y="${y}">${spans}</text>`;
}

const text = (className: string, at: PlacedText): string =>
  lines(className, at.x, at.y + BASELINE, at.lines);

const frame = (placed: PlacedFrame): string =>
  [
    `<rect class="frame" x="${placed.x}" y="${placed.y}" width="${placed.w}" height="${placed.h}" rx="10"/>`,
    text("group", placed.label),
  ].join("\n");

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

function arrow(placed: PlacedArrow, id: string): string {
  const line = `<line class="arrow" x1="${placed.x}" y1="${placed.y1}" x2="${placed.x}" y2="${placed.y2}" marker-end="url(#${id}-arrow)"/>`;
  return placed.label === undefined
    ? line
    : `${line}\n${text("link", placed.label)}`;
}

export function renderPanel(panel: Panel, id: string): string {
  const title = `<title id="${id}-title">${escapeHtml(panel.title)}</title>`;
  const drawn = layoutPanel(panel);
  return [
    `<svg class="panel" role="img" aria-labelledby="${id}-title" viewBox="0 0 ${drawn.width} ${drawn.height}" width="${drawn.width}">`,
    title,
    `<defs><marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>`,
    ...drawn.frames.map(frame),
    ...drawn.boxes.map(box),
    ...drawn.arrows.map((placed) => arrow(placed, id)),
    "</svg>",
  ].join("\n");
}
