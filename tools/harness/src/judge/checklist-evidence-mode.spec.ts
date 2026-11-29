// The judge-evidence item's mode (ADR 0080, #2206): an inventory that does not list the rule yet, such
// as a main checkout not pulled since it landed, reads it in audit, never enforce. The inventory
// lookup is mocked; only types and constants are real.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modeOf, type Inventory } from "../guardrail/index.js";
import { modesFrom } from "./checklist.js";

vi.mock("../guardrail/index.js");

const rule = (name: string, mode: "audit" | "enforce") => ({
  rule: name,
  kind: "checklist",
  mode,
  owner: "tools/harness/src/judge/checklist.ts",
});

beforeEach(() => {
  vi.mocked(modeOf).mockReset();
  vi.mocked(modeOf).mockReturnValue("enforce");
});

describe("modesFrom and judge-evidence", () => {
  it("reads judge-evidence in audit when the inventory does not list it, so an older inventory never enforces it", () => {
    const modes = modesFrom({ guardrails: [] } as unknown as Inventory);
    expect(modes.evidence).toBe("audit");
    expect(modes.ci).toBe("enforce");
  });

  it("reads judge-evidence from the inventory once it is listed, so a person can turn it to enforce", () => {
    const inventory = {
      guardrails: [rule("judge-evidence", "enforce")],
    } as unknown as Inventory;
    expect(modesFrom(inventory).evidence).toBe("enforce");
    expect(modeOf).toHaveBeenCalledWith(inventory, "judge-evidence");
  });
});
