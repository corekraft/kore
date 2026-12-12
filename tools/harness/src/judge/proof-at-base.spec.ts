import { describe, expect, it } from "vitest";
import { provesAtBase } from "./proof-at-base.js";

const HEAD = "a1b2c3d4e5f6";

const PROVING =
  "`mise run test-related x.spec.ts` exits 1 at the merge base `9f8e7d6`, so it proves the change.";

const body = (head: string, proof: string) =>
  [
    "Refs #3449",
    "",
    "## Evidence",
    "",
    `Head: \`${head}\``,
    "",
    "### Run",
    "",
    "`mise run test-related x.spec.ts` exits 0",
    "",
    "### Diagram",
    "",
    "Skipped: this profile needs no diagram, and none was given (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).",
    "",
    "### Proof",
    "",
    proof,
    "",
    "Safety pattern: none",
    "Reason: No pattern fits a bug fix.",
  ].join("\n");

describe("provesAtBase reads the Evidence section for the head", () => {
  it("is true when the section for this head shows a run proving the change at the merge base", () => {
    expect(provesAtBase(body(HEAD, PROVING), HEAD)).toBe(true);
  });

  it("is false when the section is for another head, so its proof is stale", () => {
    expect(provesAtBase(body("ffff000", PROVING), HEAD)).toBe(false);
  });

  it("is false when the body has no Evidence section", () => {
    expect(provesAtBase("Refs #3449\n\nSafety pattern: none", HEAD)).toBe(
      false,
    );
  });

  it("is false when the run passes at the merge base, so it does not prove the change", () => {
    expect(
      provesAtBase(
        body(
          HEAD,
          "`mise run test-related x.spec.ts` exits 0 at the merge base `9f8e7d6`, so it does not prove the change.",
        ),
        HEAD,
      ),
    ).toBe(false);
  });

  it("is false when the test matched no test at the merge base", () => {
    expect(
      provesAtBase(
        body(
          HEAD,
          "`mise run test-related x.spec.ts` exits 1 at the merge base `9f8e7d6` and matched no test, so it does not prove the change.",
        ),
        HEAD,
      ),
    ).toBe(false);
  });

  it("is false when the Proof part is the skip line, which proves nothing", () => {
    expect(
      provesAtBase(
        body(
          HEAD,
          "Skipped: no `--test` was given, so harness pr evidence ran no test at the merge base (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).",
        ),
        HEAD,
      ),
    ).toBe(false);
  });
});
