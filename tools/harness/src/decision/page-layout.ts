import type { Panel, PanelLink } from "./page-content-types.js";

export const CHAR_WIDTH = 7.5;
export const LINE_HEIGHT = 16;
const BOX_WIDTH = 180;
const PAD = 10;
const MARGIN = 16;
const ROW_GAP = 14;
const LANE_WIDTH = 16;
const MIN_GUTTER = 120;
const BOX_CHARS = Math.floor((BOX_WIDTH - 2 * PAD) / CHAR_WIDTH);
const FAR_LABEL_CHARS = 28;

export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface PlacedBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly title: readonly string[];
  readonly detail: readonly string[];
}
export interface PlacedGroup {
  readonly label: readonly string[];
  readonly x: number;
  readonly y: number;
}
export interface PlacedLabel {
  readonly x: number;
  readonly y: number;
  readonly lines: readonly string[];
}
export interface Route {
  readonly points: readonly Point[];
  readonly label?: PlacedLabel;
}
export interface Layout {
  readonly width: number;
  readonly height: number;
  readonly groups: readonly PlacedGroup[];
  readonly boxes: readonly PlacedBox[];
  readonly routes: readonly Route[];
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

interface Slot {
  readonly link: PanelLink;
  readonly from: number;
  readonly to: number;
  readonly first: number;
  readonly last: number;
}

function slotOf(link: PanelLink, from: number, to: number): Slot {
  if (from === to) {
    return { link, from, to, first: from, last: from };
  }
  const forward = to > from;
  return {
    link,
    from,
    to,
    first: forward ? from : from - 1,
    last: forward ? to - 1 : to,
  };
}

const isFar = (slot: Slot): boolean => Math.abs(slot.from - slot.to) > 1;

interface Columns {
  readonly x: readonly number[];
  readonly gutterX: readonly number[];
  readonly gutterWidth: readonly number[];
  readonly width: number;
}

function columnsOf(count: number, lanes: readonly number[]): Columns {
  const gutterWidth = lanes.map((n) =>
    Math.max(MIN_GUTTER, (n + 1) * LANE_WIDTH),
  );
  const x: number[] = [];
  const gutterX: number[] = [];
  let cursor = MARGIN;
  for (let i = 0; i < count; i++) {
    x.push(cursor);
    gutterX.push(cursor + BOX_WIDTH);
    cursor += BOX_WIDTH + (gutterWidth[i] ?? MIN_GUTTER);
  }
  return { x, gutterX, gutterWidth, width: cursor };
}

function stack(
  panel: Panel,
  columns: Columns,
  top: number,
): { boxes: PlacedBox[]; groups: PlacedGroup[]; bottom: number } {
  const labels = panel.groups.map((group) => wrap(group.label, BOX_CHARS));
  const headHeight = Math.max(...labels.map((l) => l.length)) * LINE_HEIGHT + 8;
  const boxes: PlacedBox[] = [];
  const groups: PlacedGroup[] = [];
  let bottom = top + headHeight;
  panel.groups.forEach((group, g) => {
    const x = columns.x[g] ?? MARGIN;
    groups.push({ label: labels[g] ?? [], x, y: top });
    let y = top + headHeight;
    for (const source of group.boxes) {
      const title = wrap(source.title, BOX_CHARS);
      const detail = wrap(source.detail ?? "", BOX_CHARS);
      const h = 2 * PAD + (title.length + detail.length) * LINE_HEIGHT;
      boxes.push({ id: source.id, x, y, w: BOX_WIDTH, h, title, detail });
      y += h + ROW_GAP;
    }
    bottom = Math.max(bottom, y - ROW_GAP);
  });
  return { boxes, groups, bottom };
}

interface Plan {
  readonly columns: Columns;
  readonly channel: number;
  readonly laneX: (gutter: number) => number;
  readonly taken: (gutter: number) => [number, number][];
}

interface Drawn {
  readonly route: Route;
  readonly bottom: number;
}

function laneCounts(slots: readonly Slot[], count: number): number[] {
  const lanes = Array.from({ length: count }, () => 0);
  for (const slot of slots) {
    lanes[slot.first] = (lanes[slot.first] ?? 0) + 1;
    if (isFar(slot)) {
      lanes[slot.last] = (lanes[slot.last] ?? 0) + 1;
    }
  }
  return lanes;
}

function allocator(columns: Columns, lanes: readonly number[]): Plan["laneX"] {
  const used = lanes.map(() => 0);
  return (gutter) => {
    const index = used[gutter] ?? 0;
    used[gutter] = index + 1;
    const width = columns.gutterWidth[gutter] ?? MIN_GUTTER;
    return (
      (columns.gutterX[gutter] ?? 0) +
      ((index + 1) * width) / ((lanes[gutter] ?? 0) + 1)
    );
  };
}

function bandHeight(slot: Slot): number {
  return isFar(slot) && slot.link.label !== undefined
    ? wrap(slot.link.label, FAR_LABEL_CHARS).length * LINE_HEIGHT + 8
    : 14;
}

function edges(slot: Slot, a: PlacedBox, b: PlacedBox): [Point, Point] {
  const forward = slot.to > slot.from;
  const start = {
    x: forward || slot.from === slot.to ? a.x + a.w : a.x,
    y: a.y + a.h / 2,
  };
  return [start, { x: forward ? b.x : b.x + b.w, y: b.y + b.h / 2 }];
}

function farRoute(
  slot: Slot,
  [a, b]: readonly [PlacedBox, PlacedBox],
  plan: Plan,
  bandTop: number,
): Drawn {
  const [start, end] = edges(slot, a, b);
  const startLane = plan.laneX(slot.first);
  const endLane = plan.laneX(slot.last);
  const height = bandHeight(slot);
  const lineY = bandTop + height - 4;
  const lines =
    slot.link.label === undefined ? [] : wrap(slot.link.label, FAR_LABEL_CHARS);
  const label =
    lines.length === 0
      ? {}
      : { label: { x: (startLane + endLane) / 2, y: bandTop, lines } };
  return {
    route: {
      points: [
        start,
        { x: startLane, y: start.y },
        { x: startLane, y: lineY },
        { x: endLane, y: lineY },
        { x: endLane, y: end.y },
        end,
      ],
      ...label,
    },
    bottom: 0,
  };
}

function freeSpot(
  taken: [number, number][],
  wanted: number,
  height: number,
): number {
  let y = wanted;
  for (const [from, to] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (y < to && y + height > from) {
      y = to;
    }
  }
  taken.push([y, y + height]);
  return y;
}

function nearRoute(
  slot: Slot,
  [a, b]: readonly [PlacedBox, PlacedBox],
  plan: Plan,
): Drawn {
  const [start, edge] = edges(slot, a, b);
  const target = slot.from === slot.to ? { x: b.x + b.w, y: edge.y } : edge;
  const lane = plan.laneX(slot.first);
  const points = [
    start,
    { x: lane, y: start.y },
    { x: lane, y: target.y },
    target,
  ];
  if (slot.link.label === undefined) {
    return { route: { points }, bottom: 0 };
  }
  const gutterWidth = plan.columns.gutterWidth[slot.first] ?? MIN_GUTTER;
  const lines = wrap(
    slot.link.label,
    Math.floor((gutterWidth - 8) / CHAR_WIDTH),
  );
  const height = lines.length * LINE_HEIGHT;
  const middle = (start.y + target.y) / 2 - height / 2;
  const y = freeSpot(
    plan.taken(slot.first),
    Math.max(middle, MARGIN + plan.channel),
    height,
  );
  const x = (plan.columns.gutterX[slot.first] ?? 0) + gutterWidth / 2;
  return { route: { points, label: { x, y, lines } }, bottom: y + height };
}

export function layoutPanel(panel: Panel): Layout {
  const column = new Map<string, number>();
  panel.groups.forEach((group, g) =>
    group.boxes.forEach((source) => column.set(source.id, g)),
  );
  const slots = panel.links.map((link) =>
    slotOf(link, column.get(link.from) ?? 0, column.get(link.to) ?? 0),
  );
  const lanes = laneCounts(slots, panel.groups.length);
  const columns = columnsOf(panel.groups.length, lanes);
  const channel = slots
    .filter(isFar)
    .reduce((sum, slot) => sum + bandHeight(slot), 0);
  const placed = stack(panel, columns, MARGIN + channel);
  const byId = new Map(placed.boxes.map((b) => [b.id, b]));
  const spots = panel.groups.map(() => [] as [number, number][]);
  const plan: Plan = {
    columns,
    channel,
    laneX: allocator(columns, lanes),
    taken: (gutter) => spots[gutter] ?? [],
  };
  let bandTop = MARGIN;
  let lowest = placed.bottom;
  const routes = slots.map((slot): Route => {
    const a = byId.get(slot.link.from);
    const b = byId.get(slot.link.to);
    if (a === undefined || b === undefined) {
      return { points: [] };
    }
    const drawn = isFar(slot)
      ? farRoute(slot, [a, b], plan, bandTop)
      : nearRoute(slot, [a, b], plan);
    bandTop += isFar(slot) ? bandHeight(slot) : 0;
    lowest = Math.max(lowest, drawn.bottom);
    return drawn.route;
  });
  return {
    width: columns.width,
    height: lowest + MARGIN,
    groups: placed.groups,
    boxes: placed.boxes,
    routes,
  };
}
