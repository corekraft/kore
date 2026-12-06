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

describe("the index lists exactly the open issues it is given, each linked to its page", () => {
  it("links each item that has a published page to it", () => {
    const html = renderIndex([
      { number: 3280, title: "Off-host backup bucket" },
    ]);
    expect(html).toContain(
      '<li><a href="decisions/3280.html">#3280 · «Off-host backup bucket»</a></li>',
    );
  });

  it("lists items in ascending issue number, whatever order they arrive in", () => {
    const html = renderIndex([
      { number: 3459, title: "b" },
      { number: 1000, title: "a" },
    ]);
    expect(html.indexOf("#1000")).toBeLessThan(html.indexOf("#3459"));
  });

  it("passes a title through the one escape function, so it cannot inject markup", () => {
    renderIndex([{ number: 5, title: '<img src="x">' }]);
    expect(escapeHtml).toHaveBeenCalledWith('<img src="x">');
  });

  it("starts with the shared head, so the policy meta comes first as on every page", () => {
    const html = renderIndex([{ number: 1, title: "t" }]);
    expect(html.startsWith("<HEAD>\n<body>")).toBe(true);
    expect(pageHead).toHaveBeenCalledWith(
      "Kore · Owner decisions",
      expect.stringContaining("overflow-wrap:anywhere"),
    );
  });

  it("loads nothing from the network", () => {
    const html = renderIndex([{ number: 1, title: "t" }]);
    expect(html).not.toMatch(/src=|https?:\/\/|rel="stylesheet"/);
  });
});
