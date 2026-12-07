import { beforeEach, describe, expect, it, vi } from "vitest";
import { validContent } from "./page-content-support.js";
import { escapeHtml } from "./page-escape.js";
import { renderPage } from "./page-render.js";
import { pageHead } from "./page-shell.js";
import { renderPanel } from "./page-svg.js";

vi.mock("./page-escape.js", () => ({ escapeHtml: vi.fn() }));
vi.mock("./page-shell.js", () => ({ pageHead: vi.fn() }));
vi.mock("./page-svg.js", () => ({ renderPanel: vi.fn() }));

const EDITED = "2026-12-07T10:00:00Z";
const LATER = "2026-12-08T09:00:00Z";

function headOf(call: number): string {
  return String(vi.mocked(pageHead).mock.calls[call]?.[2]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(escapeHtml).mockImplementation((value) => `«${value}»`);
  vi.mocked(pageHead).mockReturnValue("<HEAD>");
  vi.mocked(renderPanel).mockImplementation((_panel, id) => `<svg ${id}>`);
});

describe("the page carries the time its issue body was last edited", () => {
  it("writes that time in a meta element of the head it passes to pageHead", () => {
    renderPage(validContent(), "3459", EDITED);
    expect(headOf(0)).toBe(`<meta name="body-edited" content="«${EDITED}»">`);
  });

  it("passes no head fragment when no time is given, as for check and render", () => {
    renderPage(validContent(), "3459");
    expect(headOf(0)).toBe("");
  });

  it("escapes the time as every other value is escaped", () => {
    renderPage(validContent(), "3459", 'x"><script>');
    expect(escapeHtml).toHaveBeenCalledWith('x"><script>');
    expect(headOf(0)).toContain('content="«x"><script>»"');
  });

  it("gives a different head when the body was edited, so a publish writes a new commit", () => {
    renderPage(validContent(), "3459", EDITED);
    renderPage(validContent(), "3459", LATER);
    expect(headOf(0)).not.toBe(headOf(1));
  });

  it("gives the same head when the body was not edited, so a publish writes nothing", () => {
    renderPage(validContent(), "3459", EDITED);
    renderPage(validContent(), "3459", EDITED);
    expect(headOf(0)).toBe(headOf(1));
  });
});
