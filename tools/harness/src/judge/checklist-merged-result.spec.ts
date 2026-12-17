import { describe, expect, it } from "vitest";
import {
  ITEMS,
  evaluateChecklist,
  modesFrom,
  type Findings,
  type ItemModes,
} from "./checklist.js";

const MERGE_FAILED: Findings = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  "principles-review": { result: "pass" },
  "pattern-match": { result: "pass" },
  "merged-result": {
    result: "fail",
    detail: 'unit-kore: no "Merge origin/main into the branch" step',
  },
};

const modesWith = (mergedResult: "audit" | "enforce"): ItemModes =>
  ({
    ...Object.fromEntries(ITEMS.map((item) => [item, "enforce"])),
    "merged-result": mergedResult,
  }) as ItemModes;

describe("evaluateChecklist refuses a head whose merge check fails only in enforce mode", () => {
  it("sends the change back when the merged-result item is enforced and its merge check fails", () => {
    const out = evaluateChecklist(MERGE_FAILED, modesWith("enforce"));

    expect(out.ok).toBe(false);
    expect(out.audited).toEqual([]);
  });

  it("records the refusal and does not send the change back while the merged-result item is in audit mode", () => {
    const out = evaluateChecklist(MERGE_FAILED, modesWith("audit"));

    expect(out.ok).toBe(true);
    expect(out.audited).toEqual([
      expect.objectContaining({
        item: "merged-result",
        rule: "judge-merged-result",
        mode: "audit",
        result: "fail",
        detail: 'unit-kore: no "Merge origin/main into the branch" step',
      }),
    ]);
  });
});

describe("modesFrom starts the merged-result item in audit mode", () => {
  it("gives the merged-result item audit mode when no guardrail lists it", () => {
    expect(modesFrom({ guardrails: [] })["merged-result"]).toBe("audit");
  });
});
