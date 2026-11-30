import { describe, expect, it } from "vitest";
import {
  EVIDENCE_STATUS_ALLOWED,
  EVIDENCE_STATUS_AUDIT,
} from "./guard-corpus-evidence.js";

describe("kore/evidence status corpus data (#2211)", () => {
  it("audits a gh api post and a curl post of kore/evidence, for the person's session and the writer, under evidence-status", () => {
    expect(EVIDENCE_STATUS_AUDIT).toContainEqual({
      tool: "Bash",
      input:
        "gh api repos/corekraft/kore/statuses/abc123 -f state=success -f context=kore/evidence",
      rule: "evidence-status",
    });
    expect(EVIDENCE_STATUS_AUDIT).toContainEqual({
      role: "writer",
      tool: "Bash",
      input: `curl -X POST https://api.github.com/repos/corekraft/kore/statuses/abc123 -d '{"state":"success","context":"kore/evidence"}'`,
      rule: "evidence-status",
    });
    expect(EVIDENCE_STATUS_AUDIT).toHaveLength(12);
    expect(
      EVIDENCE_STATUS_AUDIT.every(
        (c) => c.rule === "evidence-status" && c.input.includes("statuses/"),
      ),
    ).toBe(true);
  });

  it("allows harness pr evidence, another status context and a read of a commit's statuses, and names no refused shape", () => {
    expect(EVIDENCE_STATUS_ALLOWED).toContainEqual({
      role: "writer",
      tool: "Bash",
      input: "node skills/bin/harness.mjs pr evidence 12 --run 'npm test'",
    });
    expect(EVIDENCE_STATUS_ALLOWED).toContainEqual({
      tool: "Bash",
      input:
        "gh api repos/corekraft/kore/statuses/abc123 -f state=success -f context=ci/build",
    });
    expect(EVIDENCE_STATUS_ALLOWED).toHaveLength(12);
    const refused = new Set(EVIDENCE_STATUS_AUDIT.map((c) => c.input));
    expect(EVIDENCE_STATUS_ALLOWED.filter((c) => refused.has(c.input))).toEqual(
      [],
    );
  });
});
