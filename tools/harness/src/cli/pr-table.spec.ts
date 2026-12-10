import { describe, expect, it } from "vitest";
import { prEvidenceCommand } from "./pr-evidence-command.js";
import { prTable } from "./pr-table.js";

describe("the pr domain table holds every pull request command", () => {
  it("lists body, open, check, checks and evidence, with evidence as the evidence command", () => {
    expect(Object.keys(prTable).sort()).toEqual([
      "body",
      "check",
      "checks",
      "evidence",
      "open",
    ]);
    expect(prTable["evidence"]).toBe(prEvidenceCommand);
  });
});
