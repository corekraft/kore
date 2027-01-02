import { describe, expect, it, vi } from "vitest";
import { prEvidenceCommand } from "./pr-evidence-command.js";
import { prTable } from "./pr-table.js";
import { prTestCommand } from "./pr-test-command.js";

vi.mock("./pr-body-command.js", () => ({ prBodyCommand: {} }));

describe("the pr domain table holds every pull request command", () => {
  it("lists body, open, check, checks, test, evidence and from-result, with evidence as the evidence command", () => {
    expect(Object.keys(prTable).sort()).toEqual([
      "body",
      "check",
      "checks",
      "evidence",
      "from-result",
      "open",
      "test",
    ]);
    expect(prTable["evidence"]).toBe(prEvidenceCommand);
  });

  it("runs the related tests for harness pr test", () => {
    expect(prTable["test"]).toBe(prTestCommand);
  });
});
