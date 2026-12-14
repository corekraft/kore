import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const changes = readFileSync(
  join(ROOT, "docs/principles/changes/README.md"),
  "utf8",
);

describe("the judge-evidence line in the Changes principles", () => {
  const lines = changes
    .split("\n")
    .filter((line) => line.includes("judge-evidence"));

  it("is exactly one line", () => {
    expect(lines).toHaveLength(1);
  });

  it("is marked Audited, never Enforced", () => {
    expect(lines[0]).toContain("_Audited: `judge-evidence`_");
    expect(lines[0]).not.toContain("Enforced");
  });

  it("states the rule: evidence that matches its head and its profile", () => {
    expect(lines[0]).toMatch(/evidence/i);
    expect(lines[0]).toMatch(/head/);
    expect(lines[0]).toMatch(/profile/);
  });
});
