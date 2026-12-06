import type { Box, Panel } from "./page-content-types.js";

export const CHAR_WIDTH = 8;
export const LINE_HEIGHT = 16;
export const VIEW_WIDTH = 400;
const FRAME_X = 10;
const FRAME_WIDTH = VIEW_WIDTH - 2 * FRAME_X;
const FRAME_PAD = 16;
const FRAME_GAP = 14;
const BOX_X = 34;
const BOX_WIDTH = 300;
const BOX_PAD = 10;
const ARROW_X = BOX_X + BOX_WIDTH / 2;
const LABEL_X = ARROW_X + 12;
const GROUP_LABEL_X = FRAME_X + 16;
const MIN_GAP = 28;
const HEAD_PAD = 8;
const BOX_CHARS = Math.floor((BOX_WIDTH - 2 * BOX_PAD) / CHAR_WIDTH);
const LINK_CHARS = Math.floor(
  (FRAME_X + FRAME_WIDTH - 12 - LABEL_X) / CHAR_WIDTH,
);
const GROUP_CHARS = Math.floor((ARROW_X - 8 - GROUP_LABEL_X) / CHAR_WIDTH);

export interface PlacedText {
  readonly x: number;
  readonly y: number;
  readonly lines: readonly string[];
}
export interface PlacedBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly title: readonly string[];
  readonly detail: readonly string[];
}
export interface PlacedFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly label: PlacedText;
}
export interface PlacedArrow {
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly label?: PlacedText;
}
export interface Layout {
  readonly width: number;
  readonly height: number;
  readonly frames: readonly PlacedFrame[];
  readonly boxes: readonly PlacedBox[];
  readonly arrows: readonly PlacedArrow[];
}

function wrap(value: string, limit: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of value.split(/\s+/).filter((w) => w !== "")) {
    for (let rest = word; rest !== ""; rest = rest.slice(limit)) {
      const piece = rest.slice(0, limit);
      if (line !== "" && line.length + 1 + piece.length <= limit) {
        line = `${line} ${piece}`;
      } else {
        if (line !== "") {
          lines.push(line);
        }
        line = piece;
      }
    }
  }
  return line === "" ? lines : [...lines, line];
}

const labelLines = (box: Box): string[] =>
  box.linkLabel === undefined ? [] : wrap(box.linkLabel, LINK_CHARS);

const textHeight = (lines: readonly unknown[]): number =>
  lines.length * LINE_HEIGHT;

function placeBox(box: Box, y: number): PlacedBox {
  const title = wrap(box.title, BOX_CHARS);
  const detail = wrap(box.detail ?? "", BOX_CHARS);
  const h = 2 * BOX_PAD + textHeight(title) + textHeight(detail);
  return { x: BOX_X, y, w: BOX_WIDTH, h, title, detail };
}

function joinArrow(
  above: PlacedBox,
  below: PlacedBox,
  lines: readonly string[],
  labelY: number,
): PlacedArrow {
  const arrow = { x: ARROW_X, y1: above.y + above.h, y2: below.y };
  return lines.length === 0
    ? arrow
    : { ...arrow, label: { x: LABEL_X, y: labelY, lines } };
}

interface Flow {
  readonly boxes: PlacedBox[];
  readonly frames: PlacedFrame[];
  readonly arrows: PlacedArrow[];
  bottom: number;
}

function addGroup(
  flow: Flow,
  group: Panel["groups"][number],
  isFirst: boolean,
): void {
  const label = wrap(group.label, GROUP_CHARS);
  const entering = isFirst ? [] : labelLines(group.boxes[0] ?? { title: "" });
  const top = flow.bottom + (isFirst ? 0 : FRAME_GAP);
  const head = HEAD_PAD * 2 + Math.max(textHeight(label), textHeight(entering));
  let cursor = top + head;
  const placed: PlacedBox[] = [];
  group.boxes.forEach((source, i) => {
    const lines = labelLines(source);
    const gap = Math.max(MIN_GAP, textHeight(lines) + 12);
    const box = placeBox(source, i === 0 ? cursor : cursor + gap);
    const above = placed.at(-1) ?? flow.boxes.at(-1);
    if (above !== undefined) {
      const labelY =
        i === 0 ? top + HEAD_PAD : cursor + (gap - textHeight(lines)) / 2;
      flow.arrows.push(joinArrow(above, box, lines, labelY));
    }
    placed.push(box);
    cursor = box.y + box.h;
  });
  flow.boxes.push(...placed);
  flow.frames.push({
    x: FRAME_X,
    y: top,
    w: FRAME_WIDTH,
    h: cursor + FRAME_PAD - top,
    label: { x: GROUP_LABEL_X, y: top + HEAD_PAD, lines: label },
  });
  flow.bottom = cursor + FRAME_PAD;
}

export function layoutPanel(panel: Panel): Layout {
  const flow: Flow = { boxes: [], frames: [], arrows: [], bottom: FRAME_X };
  panel.groups.forEach((group, i) => addGroup(flow, group, i === 0));
  return {
    width: VIEW_WIDTH,
    height: flow.bottom + FRAME_X,
    frames: flow.frames,
    boxes: flow.boxes,
    arrows: flow.arrows,
  };
}
