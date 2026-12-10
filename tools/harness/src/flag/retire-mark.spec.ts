import { describe, expect, it } from "vitest";
import { withRetiredMark } from "./retire-mark.js";

const MANIFEST = `${JSON.stringify(
  {
    flags: [
      {
        name: "loop-owner-stop",
        kind: "harness",
        applies: ["local"],
        requires: ["other-flag"],
      },
      { name: "other-flag", kind: "harness", applies: ["local"] },
    ],
  },
  null,
  2,
)}\n`;

function entriesOf(text: string): Record<string, unknown>[] {
  return (JSON.parse(text) as { flags: Record<string, unknown>[] }).flags;
}

describe("withRetiredMark", () => {
  it("marks the flag's entry retired and drops its requires", () => {
    const entry = entriesOf(withRetiredMark(MANIFEST, "loop-owner-stop"))[0];

    expect(entry?.["retired"]).toBe(true);
    expect(entry).not.toHaveProperty("requires");
  });

  it("keeps every other entry as it was", () => {
    const entries = entriesOf(withRetiredMark(MANIFEST, "loop-owner-stop"));

    expect(entries.map((entry) => entry["name"])).toEqual([
      "loop-owner-stop",
      "other-flag",
    ]);
    expect(entries[1]).not.toHaveProperty("retired");
  });

  it("refuses a flag the manifest does not declare, and names it", () => {
    expect(() => withRetiredMark(MANIFEST, "missing-flag")).toThrow(
      "does not declare missing-flag",
    );
  });
});
