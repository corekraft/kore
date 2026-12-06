import { beforeEach, describe, expect, it, vi } from "vitest";
import { escapeHtml } from "./page-escape.js";
import { PAGE_CSP, pageHead } from "./page-shell.js";

vi.mock("./page-escape.js", () => ({ escapeHtml: vi.fn() }));

beforeEach(() => {
  vi.mocked(escapeHtml).mockImplementation((value) => `«${value}»`);
});

describe("every page starts with the same head", () => {
  it("puts the policy meta first after the charset, then the viewport", () => {
    expect(pageHead("T", "css")).toBe(
      `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}"><meta name="viewport" content="width=device-width, initial-scale=1"><title>«T»</title><style>css</style></head>`,
    );
  });

  it("allows no script, no network and no form", () => {
    expect(PAGE_CSP).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
    );
  });
});
