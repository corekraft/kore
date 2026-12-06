import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Panel } from "./page-content-types.js";
import { escapeHtml } from "./page-escape.js";
import { layoutPanel, type Layout } from "./page-layout.js";
import { renderPanel } from "./page-svg.js";

vi.mock("./page-escape.js", () => ({ escapeHtml: vi.fn() }));
vi.mock("./page-layout.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./page-layout.js")>()),
  layoutPanel: vi.fn(),
}));

const PANEL: Panel = { title: "Today", groups: [], links: [] };

const LAYOUT: Layout = {
  width: 400,
  height: 120,
  groups: [{ label: ["Host"], x: 16, y: 16 }],
  boxes: [
    {
      id: "a",
      x: 16,
      y: 40,
      w: 180,
      h: 60,
      title: ["Database"],
      detail: ["daily dump"],
    },
  ],
  routes: [
    {
      points: [
        { x: 196, y: 70 },
        { x: 250, y: 70 },
        { x: 250, y: 90 },
        { x: 300, y: 90 },
      ],
      label: { x: 250, y: 60, lines: ["writes", "often"] },
    },
    {
      points: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
    },
  ],
};

beforeEach(() => {
  vi.mocked(escapeHtml).mockImplementation((value) => `«${value}»`);
  vi.mocked(layoutPanel).mockReturnValue(LAYOUT);
});

describe("a panel is drawn as one inline SVG", () => {
  it("gives the drawing an accessible title as its first child", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toMatch(
      /^<svg class="panel" role="img" aria-labelledby="d1-today-title" viewBox="0 0 400 120" width="400">\n<title id="d1-today-title">«Today»<\/title>/,
    );
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("draws each box with its wrapped title and detail lines", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toContain(
      '<rect class="box" x="16" y="40" width="180" height="60" rx="6"/>',
    );
    expect(svg).toContain(
      '<text class="title" x="26" y="60"><tspan x="26" dy="0">«Database»</tspan></text>',
    );
    expect(svg).toContain(
      '<text class="detail" x="26" y="76"><tspan x="26" dy="0">«daily dump»</tspan></text>',
    );
  });

  it("draws a group label above its column", () => {
    expect(renderPanel(PANEL, "d1-today")).toContain(
      '<text class="group" x="16" y="28"><tspan x="16" dy="0">«Host»</tspan></text>',
    );
  });

  it("draws each arrow as a polyline that ends in the arrow head", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toContain(
      '<polyline class="arrow" points="196,70 250,70 250,90 300,90" marker-end="url(#d1-today-arrow)"/>',
    );
    expect(svg).toContain('<marker id="d1-today-arrow"');
  });

  it("draws a link label line by line, centred on its place", () => {
    expect(renderPanel(PANEL, "d1-today")).toContain(
      '<text class="link" x="250" y="72" text-anchor="middle"><tspan x="250" dy="0">«writes»</tspan><tspan x="250" dy="16">«often»</tspan></text>',
    );
  });

  it("passes every author string through the one escape function and no other string raw", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(vi.mocked(escapeHtml).mock.calls.map(([v]) => v)).toEqual([
      "Today",
      "Host",
      "Database",
      "daily dump",
      "writes",
      "often",
    ]);
    expect(svg.replace(/«[^»]*»/g, "")).not.toMatch(
      /Today|Host|Database|daily dump|writes|often/,
    );
  });

  it("asks the layout for the panel it was given", () => {
    renderPanel(PANEL, "x");
    expect(layoutPanel).toHaveBeenCalledWith(PANEL);
  });
});
