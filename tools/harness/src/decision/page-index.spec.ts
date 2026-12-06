import { beforeEach, describe, expect, it, vi } from "vitest";
import { escapeHtml } from "./page-escape.js";
import { renderIndex } from "./page-index.js";
import { pageHead } from "./page-shell.js";

vi.mock("./page-escape.js", () => ({ escapeHtml: vi.fn() }));
vi.mock("./page-shell.js", () => ({ pageHead: vi.fn() }));

beforeEach(() => {
  vi.mocked(escapeHtml).mockImplementation((value) => `«${value}»`);
  vi.mocked(pageHead).mockReturnValue("<HEAD>");
});

describe("the owner index lists exactly the open owner items", () => {
  it("links each item that has a published page to it", () => {
    const html = renderIndex(
      [{ number: 3280, title: "Off-host backup bucket" }],
      new Set([3280]),
    );
    expect(html).toContain(
      '<li><a href="decisions/3280.html">#3280 · «Off-host backup bucket»</a></li>',
    );
  });

  it("lists an open item with no page yet, without a link, so the gap is visible", () => {
    const html = renderIndex(
      [{ number: 3459, title: "Decision pages" }],
      new Set(),
    );
    expect(html).toContain("<li>#3459 · «Decision pages» (no page yet)</li>");
    expect(html).not.toContain("decisions/3459.html");
  });

  it("lists items in ascending issue number, whatever order they arrive in", () => {
    const html = renderIndex(
      [
        { number: 3459, title: "b" },
        { number: 1000, title: "a" },
      ],
      new Set(),
    );
    expect(html.indexOf("#1000")).toBeLessThan(html.indexOf("#3459"));
  });

  it("does not list a published page whose item is no longer open", () => {
    const html = renderIndex([], new Set([3280]));
    expect(html).not.toContain("3280");
  });

  it("passes a title through the one escape function, so it cannot inject markup", () => {
    renderIndex([{ number: 5, title: '<img src="x">' }], new Set());
    expect(escapeHtml).toHaveBeenCalledWith('<img src="x">');
  });

  it("starts with the shared head, so the policy meta comes first as on every page", () => {
    const html = renderIndex([{ number: 1, title: "t" }], new Set([1]));
    expect(html.startsWith("<HEAD>\n<body>")).toBe(true);
    expect(pageHead).toHaveBeenCalledWith(
      "Kore · Owner decisions",
      expect.stringContaining("overflow-wrap:anywhere"),
    );
  });

  it("loads nothing from the network", () => {
    const html = renderIndex([{ number: 1, title: "t" }], new Set([1]));
    expect(html).not.toMatch(/src=|https?:\/\/|rel="stylesheet"/);
  });
});
