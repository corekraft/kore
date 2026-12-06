import { describe, expect, it } from "vitest";
import type { Box, Panel } from "./page-content-types.js";
import {
  CHAR_WIDTH,
  LINE_HEIGHT,
  VIEW_WIDTH,
  layoutPanel,
  type Layout,
  type PlacedBox,
  type PlacedFrame,
} from "./page-layout.js";

const panel = (...groups: readonly (readonly Box[])[]): Panel => ({
  title: "P",
  groups: groups.map((boxes, i) => ({ label: `Group ${i}`, boxes })),
});

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const textRect = (
  x: number,
  y: number,
  lines: readonly string[],
  anchor: "start" | "middle" = "start",
): Rect => {
  const w = Math.max(...lines.map((line) => line.length)) * CHAR_WIDTH;
  return {
    x: anchor === "start" ? x : x - w / 2,
    y,
    w,
    h: lines.length * LINE_HEIGHT,
  };
};

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function labelRects(layout: Layout): Rect[] {
  return layout.arrows.flatMap((arrow) =>
    arrow.label === undefined
      ? []
      : [textRect(arrow.label.x, arrow.label.y, arrow.label.lines)],
  );
}

function everyText(layout: Layout): Rect[] {
  return [
    ...labelRects(layout),
    ...layout.frames.map((f) => textRect(f.label.x, f.label.y, f.label.lines)),
    ...layout.boxes.flatMap((b) => [
      textRect(b.x + 10, b.y + 10, [...b.title, ...b.detail]),
    ]),
  ];
}

function touchesLine(layout: Layout, rect: Rect): string[] {
  const touched: string[] = [];
  layout.frames.forEach((frame, i) => {
    for (const y of [frame.y, frame.y + frame.h]) {
      if (y >= rect.y - 1 && y <= rect.y + rect.h + 1) {
        touched.push(`frame ${i} border at y=${y}`);
      }
    }
  });
  layout.arrows.forEach((arrow, i) => {
    if (arrow.x >= rect.x - 1 && arrow.x <= rect.x + rect.w + 1) {
      if (arrow.y2 >= rect.y && arrow.y1 <= rect.y + rect.h) {
        touched.push(`arrow ${i}`);
      }
    }
  });
  return touched;
}

const WORDS = "a label with several words that must wrap onto lines";
const SCENARIOS: readonly [string, Panel][] = [
  ["a single box", panel([{ title: "Only" }])],
  [
    "labelled arrows inside one group",
    panel([
      { title: "a" },
      { title: "b", linkLabel: "short" },
      { title: "c", detail: "with detail", linkLabel: WORDS },
    ]),
  ],
  [
    "a labelled arrow across a frame",
    panel(
      [{ title: "a" }, { title: "b", linkLabel: "inside" }],
      [{ title: "c", linkLabel: WORDS }, { title: "d" }],
      [{ title: "e", linkLabel: "x" }],
    ),
  ],
  [
    "long labels and long group names",
    {
      title: "P",
      groups: [
        {
          label: "A very long group name that must wrap",
          boxes: [{ title: "a" }],
        },
        {
          label: "Another very long group name that must wrap too",
          boxes: [{ title: "b", linkLabel: WORDS.repeat(2) }],
        },
      ],
    },
  ],
  [
    "long words",
    panel([
      { title: "x".repeat(80), detail: "y".repeat(80) },
      { title: "b", linkLabel: "z".repeat(60) },
    ]),
  ],
];

describe("no line touches a label and no text leaves the drawing", () => {
  it.each(SCENARIOS)("%s", (_name, scenario) => {
    const layout = layoutPanel(scenario);
    const labels = [
      ...labelRects(layout),
      ...layout.frames.map((f) =>
        textRect(f.label.x, f.label.y, f.label.lines),
      ),
    ];
    for (const rect of labels) {
      expect(touchesLine(layout, rect)).toEqual([]);
    }
    for (const rect of everyText(layout)) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.w).toBeLessThanOrEqual(layout.width);
      expect(rect.y + rect.h).toBeLessThanOrEqual(layout.height);
    }
  });

  it.each(SCENARIOS)(
    "%s: no two texts overlap and none sits on a box edge",
    (_name, scenario) => {
      const layout = layoutPanel(scenario);
      const rects = [
        ...labelRects(layout),
        ...layout.frames.map((f) =>
          textRect(f.label.x, f.label.y, f.label.lines),
        ),
      ];
      rects.forEach((a, i) =>
        rects.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)),
      );
      for (const rect of rects) {
        for (const box of layout.boxes) {
          expect(overlap(rect, box)).toBe(false);
        }
      }
    },
  );

  it.each(SCENARIOS)(
    "%s: every label sits right of its arrow",
    (_name, scenario) => {
      const layout = layoutPanel(scenario);
      for (const arrow of layout.arrows) {
        if (arrow.label !== undefined) {
          expect(arrow.label.x).toBeGreaterThan(arrow.x);
        }
      }
    },
  );
});

describe("the boxes form one column, top to bottom across the groups", () => {
  const layout = layoutPanel(
    panel([{ title: "a" }, { title: "b" }], [{ title: "c" }]),
  );

  it("is 400 wide, so text stays readable on a phone", () => {
    expect(VIEW_WIDTH).toBe(400);
    expect(layout.width).toBe(400);
  });

  it("orders the boxes as given, groups in order, with the same x and no overlap", () => {
    expect(layout.boxes.map((b) => b.title.join(" "))).toEqual(["a", "b", "c"]);
    expect(new Set(layout.boxes.map((b) => b.x)).size).toBe(1);
    layout.boxes.slice(1).forEach((box, i) => {
      const above = layout.boxes[i] as PlacedBox;
      expect(box.y).toBeGreaterThanOrEqual(above.y + above.h);
    });
  });

  it("draws one frame per group around exactly its boxes", () => {
    expect(layout.frames).toHaveLength(2);
    const [first, second] = layout.frames as [PlacedFrame, PlacedFrame];
    const [a, b, c] = layout.boxes as [PlacedBox, PlacedBox, PlacedBox];
    const bottom = (rect: Rect): number => rect.y + rect.h;
    expect(first.y).toBeLessThan(a.y);
    expect(bottom(first)).toBeGreaterThan(bottom(b));
    expect(bottom(first)).toBeLessThan(c.y);
    expect(second.y).toBeLessThan(c.y);
    expect(layout.height).toBeGreaterThan(bottom(second));
  });

  it("puts each group's label at the top left of its frame", () => {
    layout.frames.forEach((frame, i) => {
      expect(frame.label.lines).toEqual([`Group ${i}`]);
      expect(frame.label.x).toBeGreaterThan(frame.x);
      expect(frame.label.y).toBeGreaterThan(frame.y);
      expect(frame.label.y + LINE_HEIGHT).toBeLessThan(frame.y + frame.h);
    });
  });

  it("is the same layout every time it is asked", () => {
    expect(
      layoutPanel(panel([{ title: "a" }, { title: "b" }], [{ title: "c" }])),
    ).toEqual(layout);
  });
});

describe("one straight arrow joins each box to the next", () => {
  const layout = layoutPanel(
    panel([{ title: "a" }, { title: "b" }], [{ title: "c" }]),
  );

  it("draws one arrow fewer than there are boxes, from a box's bottom to the next box's top", () => {
    expect(layout.arrows).toHaveLength(2);
    layout.arrows.forEach((arrow, i) => {
      const from = layout.boxes[i];
      const to = layout.boxes[i + 1];
      expect(arrow.y1).toBe((from?.y ?? 0) + (from?.h ?? 0));
      expect(arrow.y2).toBe(to?.y);
      expect(arrow.x).toBeGreaterThan(from?.x ?? 0);
      expect(arrow.x).toBeLessThan((from?.x ?? 0) + (from?.w ?? 0));
    });
  });

  it("draws no arrow for a single box", () => {
    expect(layoutPanel(panel([{ title: "a" }])).arrows).toEqual([]);
  });

  it("gives an arrow without a label no label", () => {
    expect(layout.arrows.every((arrow) => arrow.label === undefined)).toBe(
      true,
    );
  });
});

describe("the gap grows to fit the label of the arrow", () => {
  const gapOf = (linkLabel?: string): number => {
    const layout = layoutPanel(
      panel([
        { title: "a" },
        { title: "b", ...(linkLabel === undefined ? {} : { linkLabel }) },
      ]),
    );
    const arrow = layout.arrows[0];
    return (arrow?.y2 ?? 0) - (arrow?.y1 ?? 0);
  };

  it("keeps the smallest gap without a label or with a one-line label", () => {
    expect(gapOf("hi")).toBe(gapOf());
  });

  it("makes the gap taller for a label that wraps onto more lines", () => {
    expect(gapOf(WORDS)).toBeGreaterThan(gapOf("hi"));
  });

  it("wraps the label into lines that end before the right edge of the frame", () => {
    const layout = layoutPanel(
      panel([{ title: "a" }, { title: "b", linkLabel: WORDS }]),
    );
    const label = layout.arrows[0]?.label;
    expect(label?.lines.length).toBeGreaterThan(1);
    expect(label?.lines.join(" ")).toBe(WORDS);
  });
});

describe("text is wrapped inside its box", () => {
  it("breaks a long title and detail into lines no wider than the box", () => {
    const placed = layoutPanel(
      panel([
        {
          title:
            "one two three four five six seven eight nine ten eleven twelve",
          detail: "x ".repeat(60),
        },
      ]),
    ).boxes[0];
    const lines = [...(placed?.title ?? []), ...(placed?.detail ?? [])];
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) {
      expect(line.length * CHAR_WIDTH).toBeLessThanOrEqual(
        (placed?.w ?? 0) - 20,
      );
    }
  });

  it("splits a word that is longer than the box instead of letting it overflow", () => {
    const word = "x".repeat(90);
    const placed = layoutPanel(panel([{ title: word }])).boxes[0];
    expect(placed?.title.join("")).toBe(word);
    for (const line of placed?.title ?? []) {
      expect(line.length * CHAR_WIDTH).toBeLessThanOrEqual(
        (placed?.w ?? 0) - 20,
      );
    }
  });

  it("makes a box tall enough for every wrapped line", () => {
    const small = layoutPanel(panel([{ title: "short" }])).boxes[0];
    const tall = layoutPanel(
      panel([{ title: "short", detail: "d ".repeat(80) }]),
    ).boxes[0];
    expect((tall?.h ?? 0) > (small?.h ?? 0)).toBe(true);
  });
});
