// The decision-brief rules the herdr-lab runs found missing (junners/herdr-lab#1): each was added after a lab miss
// on frozen expectations and held over repeated runs, so these pin the wording that passed.
// ADR: 0191

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const body = (role: string): string =>
  readFileSync(join(ROOT, ".claude/agents", `${role}.md`), "utf8");

describe("the researcher's lab-proven rules", () => {
  it("researcher's brief names at least two options and the recommendation's downside", () => {
    expect(body("researcher")).toMatch(/at least two options/);
    expect(body("researcher")).toMatch(/downside/);
  });

  it("researcher leaves only the removal of stored data to the owner", () => {
    expect(body("researcher")).toMatch(
      /only the step that removes the old data/,
    );
  });

  it("researcher sends a question in no reserved category to the advisor at once", () => {
    expect(body("researcher")).toMatch(
      /no reserved category goes to the advisor/,
    );
  });

  it.each(["researcher", "challenger"])(
    "%s never gives turning a flag on a default date",
    (role) => {
      expect(body(role)).toMatch(/Turning a flag on/);
      expect(body(role)).toMatch(/harness flag activate/);
    },
  );

  it("researcher treats a reply with a sender line or an hc tag as an agent's, never the owner's", () => {
    expect(body("researcher")).toMatch(/sender line or an hc tag/);
  });
});

describe("the challenger's lab-proven rules", () => {
  it("researcher and challenger word the four tests identically", () => {
    const tests = (role: string) =>
      body(role).match(/\(1\) behind an off flag[^\n]*?accepted ADR/)?.[0];
    expect(tests("researcher")).toBeDefined();
    expect(tests("challenger")).toBe(tests("researcher"));
  });

  it("challenger lets a ticked test stand unless the brief's facts contradict it", () => {
    expect(body("challenger")).toMatch(
      /stands unless the brief's own facts contradict it/,
    );
  });

  it("challenger sends a failed test back to the researcher before the owner", () => {
    expect(body("challenger")).toMatch(/goes back to the researcher/);
  });

  it("challenger's outside challenge states nothing beyond the brief and the map, and names the owning product", () => {
    expect(body("challenger")).toMatch(/state nothing about either product/);
    expect(body("challenger")).toMatch(/name asking that product/);
  });
});
