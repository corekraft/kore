import { describe, expect, it } from "vitest";
import type { Panel } from "./page-content-types.js";
import {
  CHAR_WIDTH,
  layoutPanel,
  type Layout,
  type PlacedBox,
  type Point,
} from "./page-layout.js";

const box = (id: string, title = id, detail?: string) => ({
  id,
  title,
  ...(detail === undefined ? {} : { detail }),
});

const panel = (
  groups: readonly (readonly ReturnType<typeof box>[])[],
  links: readonly { from: string; to: string; label?: string }[],
): Panel => ({
  title: "P",
  groups: groups.map((boxes, i) => ({ label: `Group ${i}`, boxes })),
  links,
});

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function crosses(a: Point, b: Point, r: Rect): boolean {
  const inset = 1;
  const left = r.x + inset;
  const right = r.x + r.w - inset;
  const top = r.y + inset;
  const bottom = r.y + r.h - inset;
  const loX = Math.min(a.x, b.x);
  const hiX = Math.max(a.x, b.x);
  const loY = Math.min(a.y, b.y);
  const hiY = Math.max(a.y, b.y);
  return hiX > left && loX < right && hiY > top && loY < bottom;
}

function routeHitsText(layout: Layout): string[] {
  const hits: string[] = [];
  layout.routes.forEach((route, r) => {
    for (let i = 1; i < route.points.length; i++) {
      const [a, b] = [route.points[i - 1], route.points[i]];
      if (a === undefined || b === undefined) {
        continue;
      }
      for (const placed of layout.boxes) {
        if (crosses(a, b, placed)) {
          hits.push(`route ${r} segment ${i} crosses box ${placed.id}`);
        }
      }
    }
  });
  return hits;
}

function labelHitsText(layout: Layout): string[] {
  const hits: string[] = [];
  layout.routes.forEach((route, r) => {
    const label = route.label;
    if (label === undefined) {
      return;
    }
    const width = Math.max(...label.lines.map((l) => l.length)) * CHAR_WIDTH;
    const rect = {
      x: label.x - width / 2,
      y: label.y,
      w: width,
      h: label.lines.length * 16,
    };
    for (const placed of layout.boxes) {
      const apart =
        rect.x + rect.w <= placed.x ||
        rect.x >= placed.x + placed.w ||
        rect.y + rect.h <= placed.y ||
        rect.y >= placed.y + placed.h;
      if (!apart) {
        hits.push(`label ${r} overlaps box ${placed.id}`);
      }
    }
    if (rect.x < 0 || rect.x + rect.w > layout.width) {
      hits.push(`label ${r} leaves the drawing sideways`);
    }
    if (rect.y < 0 || rect.y + rect.h > layout.height) {
      hits.push(`label ${r} leaves the drawing vertically`);
    }
  });
  return hits;
}

const WORDS = "a label with several words to wrap";

const scenarios: readonly [string, Panel][] = [
  [
    "a link between neighbouring groups",
    panel([[box("a")], [box("b")]], [{ from: "a", to: "b", label: WORDS }]),
  ],
  [
    "a link back to the left",
    panel([[box("a")], [box("b")]], [{ from: "b", to: "a", label: "back" }]),
  ],
  [
    "a link that skips a whole group",
    panel(
      [[box("a")], [box("m", "Middle box in the way")], [box("c")]],
      [{ from: "a", to: "c", label: WORDS }],
    ),
  ],
  [
    "a link that skips a group, leftwards",
    panel(
      [[box("a")], [box("m", "Middle")], [box("c")]],
      [{ from: "c", to: "a", label: "left" }],
    ),
  ],
  [
    "a link inside one group that skips a sibling",
    panel(
      [[box("a"), box("s", "Sibling in the way", "with detail"), box("c")]],
      [{ from: "a", to: "c", label: WORDS }],
    ),
  ],
  [
    "many links crowded into one gutter",
    panel(
      [
        [box("a"), box("b"), box("c")],
        [box("x"), box("y"), box("z")],
      ],
      [
        { from: "a", to: "x", label: WORDS },
        { from: "b", to: "y", label: WORDS },
        { from: "c", to: "z", label: WORDS },
        { from: "x", to: "a", label: WORDS },
        { from: "a", to: "c", label: WORDS },
      ],
    ),
  ],
  [
    "long words and long details",
    panel(
      [
        [box("a", "Averyveryveryveryverylongwordinatitle", "d ".repeat(60))],
        [box("b")],
      ],
      [{ from: "a", to: "b", label: "Averyveryveryveryverylongwordinalabel" }],
    ),
  ],
];

describe("arrows and labels stay out of every box's text", () => {
  it.each(scenarios)("%s", (_name, scenario) => {
    const layout = layoutPanel(scenario);
    expect(routeHitsText(layout)).toEqual([]);
    expect(labelHitsText(layout)).toEqual([]);
  });

  it("lays every route from the edge of one box to the edge of the other", () => {
    const layout = layoutPanel(
      panel([[box("a")], [box("b")]], [{ from: "a", to: "b" }]),
    );
    const [a, b] = layout.boxes as [PlacedBox, PlacedBox];
    const points = layout.routes[0]?.points ?? [];
    expect(points[0]).toEqual({ x: a.x + a.w, y: a.y + a.h / 2 });
    expect(points.at(-1)).toEqual({ x: b.x, y: b.y + b.h / 2 });
  });
});

describe("groups run left to right and boxes stack inside them", () => {
  const layout = layoutPanel(panel([[box("a"), box("b")], [box("c")]], []));
  const at = (id: string) => layout.boxes.find((b) => b.id === id);

  it("puts a later group to the right of an earlier one", () => {
    expect((at("c")?.x ?? 0) >= (at("a")?.x ?? 0) + (at("a")?.w ?? 0)).toBe(
      true,
    );
  });

  it("stacks the boxes of a group top to bottom without overlap", () => {
    expect((at("b")?.y ?? 0) >= (at("a")?.y ?? 0) + (at("a")?.h ?? 0)).toBe(
      true,
    );
    expect(at("a")?.x).toBe(at("b")?.x);
  });

  it("keeps every box inside the drawing", () => {
    for (const placed of layout.boxes) {
      expect(placed.x + placed.w).toBeLessThanOrEqual(layout.width);
      expect(placed.y + placed.h).toBeLessThanOrEqual(layout.height);
    }
  });

  it("is the same layout every time it is asked", () => {
    expect(layoutPanel(panel([[box("a"), box("b")], [box("c")]], []))).toEqual(
      layout,
    );
  });
});

describe("text is wrapped inside its box", () => {
  it("breaks a long title and a long detail into lines no wider than the box", () => {
    const layout = layoutPanel(
      panel(
        [
          [
            box(
              "a",
              "one two three four five six seven eight nine",
              "x ".repeat(40),
            ),
          ],
        ],
        [],
      ),
    );
    const placed = layout.boxes[0];
    const lines = [...(placed?.title ?? []), ...(placed?.detail ?? [])];
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) {
      expect(line.length * CHAR_WIDTH).toBeLessThanOrEqual(
        (placed?.w ?? 0) - 20,
      );
    }
    expect(placed?.title.join(" ")).toBe(
      "one two three four five six seven eight nine",
    );
  });

  it("splits a word that is longer than the box instead of letting it overflow", () => {
    const word = "x".repeat(60);
    const placed = layoutPanel(panel([[box("a", word)]], [])).boxes[0];
    expect(placed?.title.join("")).toBe(word);
    for (const line of placed?.title ?? []) {
      expect(line.length * CHAR_WIDTH).toBeLessThanOrEqual(
        (placed?.w ?? 0) - 20,
      );
    }
  });

  it("makes a box tall enough for every wrapped line", () => {
    const small = layoutPanel(panel([[box("a", "short")]], [])).boxes[0];
    const tall = layoutPanel(panel([[box("a", "short", "d ".repeat(60))]], []))
      .boxes[0];
    expect((tall?.h ?? 0) > (small?.h ?? 0)).toBe(true);
  });
});

describe("the group labels", () => {
  it("place each label above its own column", () => {
    const layout = layoutPanel(panel([[box("a")], [box("b")]], []));
    expect(layout.groups.map((g) => g.label)).toEqual([
      ["Group 0"],
      ["Group 1"],
    ]);
    expect(layout.groups[0]?.x).toBe(layout.boxes[0]?.x);
    expect(layout.groups[1]?.x).toBe(layout.boxes[1]?.x);
  });
});
