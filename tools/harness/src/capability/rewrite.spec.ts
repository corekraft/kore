import { describe, expect, it } from "vitest";
import { rewriteStatuses } from "./rewrite.js";

const DOCUMENT = [
  "---",
  "status: active",
  "summary: Knowledge health",
  "last-verified: 2026-11-29",
  "owner: knowledge",
  "capabilities: [",
  '  { id: "kb-check", title: "Knowledge health check", status: "built", flag: "kb.health", products: ["kore-local"], items: [2278], decided-by: [], environments: { status: "outcome 12" } },',
  '  { status: decided, id: "kb-links", title: "Link check", flag: none, flag-reason: "no-behaviour-change", products: ["kore-local"], items: [], decided-by: [193], environments: {}, },',
  "]",
  "---",
  "",
  "# Knowledge",
  "",
  "status: built",
  "",
].join("\n");

describe("rewriteStatuses", () => {
  it("replaces the status token of each named capability, keeping its quoting", () => {
    const next = rewriteStatuses(
      DOCUMENT,
      new Map([
        ["kb-check", "proven"],
        ["kb-links", "contract"],
      ]),
    );
    expect(next).toBe(
      DOCUMENT.replace(
        'status: "built", flag: "kb.health"',
        'status: "proven", flag: "kb.health"',
      ).replace("status: decided, id", "status: contract, id"),
    );
  });

  it("changes nothing else: an environment named status, the front matter and the body are kept", () => {
    const next = rewriteStatuses(DOCUMENT, new Map([["kb-check", "live"]]));
    expect(next).toContain('environments: { status: "outcome 12" }');
    expect(next).toContain("status: active\n");
    expect(next).toContain("last-verified: 2026-11-29\n");
    expect(next.endsWith("# Knowledge\n\nstatus: built\n")).toBe(true);
  });

  it("returns the same text when a named capability already holds the status, so a second run changes nothing", () => {
    const once = rewriteStatuses(DOCUMENT, new Map([["kb-check", "proven"]]));
    expect(rewriteStatuses(once, new Map([["kb-check", "proven"]]))).toBe(once);
    expect(rewriteStatuses(DOCUMENT, new Map([["kb-check", "built"]]))).toBe(
      DOCUMENT.replace(
        'status: "built", flag: "kb.health"',
        'status: "built-dark", flag: "kb.health"',
      ),
    );
  });

  it.each(["decided", "contract", "proven", "live"] as const)(
    "writes each token of the ladder: %s",
    (token) => {
      expect(rewriteStatuses(DOCUMENT, new Map([["kb-check", token]]))).toBe(
        DOCUMENT.replace(
          'status: "built", flag: "kb.health"',
          `status: "${token}", flag: "kb.health"`,
        ),
      );
      expect(rewriteStatuses(DOCUMENT, new Map([["kb-links", token]]))).toBe(
        DOCUMENT.replace("status: decided, id", `status: ${token}, id`),
      );
    },
  );

  it("writes the unquoted token built-dark for the built rung", () => {
    expect(rewriteStatuses(DOCUMENT, new Map([["kb-links", "built"]]))).toBe(
      DOCUMENT.replace("status: decided, id", "status: built-dark, id"),
    );
  });

  it("leaves a capability that is not named as it is, and an empty map changes nothing", () => {
    expect(rewriteStatuses(DOCUMENT, new Map())).toBe(DOCUMENT);
    expect(rewriteStatuses(DOCUMENT, new Map([["unknown-id", "live"]]))).toBe(
      DOCUMENT,
    );
  });

  it("returns the text unchanged when it has no capabilities list to rewrite", () => {
    const bare = "---\nstatus: active\n---\n\nstatus: built\n";
    expect(rewriteStatuses(bare, new Map([["kb-check", "live"]]))).toBe(bare);
  });
});
