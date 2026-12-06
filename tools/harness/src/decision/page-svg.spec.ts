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

const PANEL: Panel = { title: "Today", groups: [] };

const LAYOUT: Layout = {
  width: 400,
  height: 120,
  frames: [
    { x: 10, y: 10, w: 380, h: 100, label: { x: 26, y: 18, lines: ["Host"] } },
  ],
  boxes: [
    {
      x: 34,
      y: 40,
      w: 300,
      h: 30,
      title: ["Database"],
      detail: ["daily dump"],
    },
    { x: 34, y: 90, w: 300, h: 20, title: ["Disk"], detail: [] },
  ],
  arrows: [
    {
      x: 184,
      y1: 70,
      y2: 90,
      label: { x: 196, y: 72, lines: ["writes", "often"] },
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

  it("draws each group as a dashed frame with its label at the top left", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toContain(
      '<rect class="frame" x="10" y="10" width="380" height="100" rx="10"/>',
    );
    expect(svg).toContain(
      '<text class="group" x="26" y="30"><tspan x="26" dy="0">«Host»</tspan></text>',
    );
  });

  it("draws each box with its wrapped title and detail lines", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toContain(
      '<rect class="box" x="34" y="40" width="300" height="30" rx="6"/>',
    );
    expect(svg).toContain(
      '<text class="title" x="44" y="60"><tspan x="44" dy="0">«Database»</tspan></text>',
    );
    expect(svg).toContain(
      '<text class="detail" x="44" y="76"><tspan x="44" dy="0">«daily dump»</tspan></text>',
    );
  });

  it("draws each arrow as one straight line that ends in the arrow head", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(svg).toContain(
      '<line class="arrow" x1="184" y1="70" x2="184" y2="90" marker-end="url(#d1-today-arrow)"/>',
    );
    expect(svg).toContain('<marker id="d1-today-arrow"');
  });

  it("draws an arrow's label line by line, to the right of the arrow", () => {
    expect(renderPanel(PANEL, "d1-today")).toContain(
      '<text class="link" x="196" y="84"><tspan x="196" dy="0">«writes»</tspan><tspan x="196" dy="16">«often»</tspan></text>',
    );
  });

  it("passes every author string through the one escape function and no other string raw", () => {
    const svg = renderPanel(PANEL, "d1-today");
    expect(vi.mocked(escapeHtml).mock.calls.map(([v]) => v)).toEqual([
      "Today",
      "Host",
      "Database",
      "daily dump",
      "Disk",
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
