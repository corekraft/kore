import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const writer = readFileSync(join(ROOT, ".claude/agents/writer.md"), "utf8");

/** Step 3 of the writer prompt, the one line that describes the evidence profiles. */
const step = writer.split("\n").find((line) => line.startsWith("3. ")) ?? "";

describe("the evidence profiles in the writer prompt", () => {
  it("no longer lists shape:contract under the code profile", () => {
    expect(step).toContain("A code profile (");
    expect(step).not.toMatch(/A code profile \([^)]*shape:contract/);
  });

  it("gives a shape:contract PR its own contract profile, which renders its overlays at the merge base and the head", () => {
    expect(step).toContain(
      "A `shape:contract` PR has its own contract profile",
    );
    expect(step).toContain("at the merge base and at the head");
    expect(step).toContain("byte-identical");
  });

  it("tells a writer to build the kore CLI, or pr evidence refuses a contract before anything runs", () => {
    expect(step).toContain("npm --prefix tools/kore run build");
    expect(step).toContain("or `pr evidence` refuses before anything runs");
  });
});
