import { describe, expect, it } from "vitest";
import { UNPROVEN_ITEM, unprovenFindings } from "./profile-match.js";
import { PROOF_SKIP } from "./section.js";

const section = (proof: string) =>
  [
    "## Evidence",
    "Head: `abc1234`",
    "### Run",
    "`npm test` exits 0",
    "### Proof",
    proof,
  ].join("\n\n");

const PROVES =
  "`npx vitest run a.spec.ts` exits 1 at the merge base `base1`, so it proves the change.";
const PASSES =
  "`npx vitest run b.spec.ts` exits 0 at the merge base `base1`, so it does not prove the change.";
const NOT_ENOUGH =
  "`npx vitest run c.spec.ts` exits 1 at the merge base `base1` only on a missing import or module, which is not enough to prove the change.";
const NO_MATCH =
  "`npx vitest run d.spec.ts` exits 1 at the merge base `base1` and matched no test, so it does not prove the change.";
const NOT_RUN =
  "`vitestx e.spec.ts` could not run at the merge base: `vitestx` (exit 127). Its assertions never ran, so it does not prove the change.";

describe("unprovenFindings", () => {
  it("finds nothing when a named test fails at the merge base on an assertion", () => {
    expect(unprovenFindings(42, section(`${PROVES}\n\n${PASSES}`))).toEqual(
      [],
    );
  });

  it("finds nothing when the Proof part names no test run at the merge base", () => {
    expect(unprovenFindings(42, section(PROOF_SKIP))).toEqual([]);
    expect(unprovenFindings(42, section("Brief: #7, the decision."))).toEqual(
      [],
    );
    expect(unprovenFindings(42, "## Evidence\n\n### Run")).toEqual([]);
  });

  it("finds a Proof part whose only test failed to load at the merge base, naming the command and the fix", () => {
    expect(unprovenFindings(42, section(NOT_ENOUGH))).toEqual([
      {
        item: UNPROVEN_ITEM,
        file: "PR body",
        detail:
          "no named test in the Proof part fails at the merge base on an assertion, so the evidence does not prove the change: `npx vitest run c.spec.ts` failed only on a missing import or module",
        fix: "run harness pr evidence 42 with --test '<command>' for a test that touches the changed code and fails at the merge base on an assertion",
      },
    ]);
  });

  it("names every test that does not prove the change, and why", () => {
    const [found] = unprovenFindings(
      7,
      section([PASSES, NO_MATCH, NOT_RUN].join("\n\n```text\nout\n```\n\n")),
    );
    expect(found?.detail).toContain(
      "`npx vitest run b.spec.ts` passes at the merge base, so it does not touch the change",
    );
    expect(found?.detail).toContain(
      "`npx vitest run d.spec.ts` matched no test",
    );
    expect(found?.detail).toContain("`vitestx e.spec.ts` could not run");
  });

  it("ignores a proving phrase inside a test's output block", () => {
    const quoted = `${PASSES}\n\n\`\`\`text\n${PROVES}\n\`\`\``;
    expect(unprovenFindings(42, section(quoted))).toHaveLength(1);
  });
});
