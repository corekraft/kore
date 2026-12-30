import { describe, expect, it, vi } from "vitest";
import { prEvidenceCommand } from "./pr-evidence-command.js";
import { prTable } from "./pr-table.js";

vi.mock("./pr-body-command.js", () => ({ prBodyCommand: {} }));

describe("the pr domain table holds every pull request command", () => {
  it("lists body, open, check, checks, evidence, from-result and quick-checks, with evidence as the evidence command", () => {
    expect(Object.keys(prTable).sort()).toEqual([
      "body",
      "check",
      "checks",
      "evidence",
      "from-result",
      "open",
      "quick-checks",
    ]);
    expect(prTable["evidence"]).toBe(prEvidenceCommand);
  });
});
