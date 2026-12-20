import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (path: string): string =>
  readFileSync(resolve(repo, path), "utf8");

const ADR_0288 =
  "docs/domains/evidence-activation/decisions/0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md";
const ADR_0291 =
  "docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md";
const PLAN = "infra/plans/25-flag-service.md";

const REFINED_0288 =
  "Refined 2026-12-18 ([Make advance read the confirmed stage record and remove the inline proof](https://github.com/corekraft/kore/issues/6134)): Version 1 finds the record by flag, stage before and digest. It takes the newest record of that key, stored after the flag's last change of stage, and it must have the verdict confirmed. A change of the stage is a row of the table changes whose to_stage differs from its from_stage, such as declare, advance or return. A return makes each earlier record useless, so the flag needs a new record to advance again. The service compares the order of the rows in changes, not the time. It checks no run, because no document defines a run and the stage record has no run field; a later ADR may define one.";

const REFINED_0291 =
  "Refined 2026-12-18 ([Make advance read the confirmed stage record and remove the inline proof](https://github.com/corekraft/kore/issues/6134)): The table stage_records also holds the fields source and reference. The source is live-run, owner-waiver or platform-window. advance reads the newest record of the stage before for the digest of the flag. The service stored that record after the last change of the stage of the flag. advance checks no run. The service compares the order of the rows in changes, not the time. It ignores a proof field in its body. The proof of an advance row in changes holds source, reference, digest and record_id of that record.";

const KEYCLOAK_0291 = "Refined 2026-12-17 ([Check Keycloak tokens";

const STEP_9_STAGE_RECORD =
  "- [ ] Write the stage record as in the stage-record ADR. It holds the stage, the digest, the verdict, the source, the reference and the counts. The source of the verdict is the runtime proof, and the counts are information only. The counts are of treated and control users, and of bad users in each. The reference names the evidence, for example a run name or an issue, and it holds counts and no identity. A new digest makes the earlier records of the flag invalid.";

const STEP_7_ITEM_4 =
  "  4. Post the live-run record. It is a stage 0 record with the source live-run. Post it after the baseline record, so that it is the newest.";

const countOf = (text: string, part: string): number =>
  text.split(part).length - 1;

describe("the ADR on a staged flag records the stage record rule of advance", () => {
  it("holds the Refined 2026-12-18 line once, between its Refines list and its Context", () => {
    const text = read(ADR_0288);
    expect(countOf(text, REFINED_0288)).toBe(1);
    expect(text).toContain(`\n\n${REFINED_0288}\n\n`);
    expect(text.indexOf(REFINED_0288)).toBeGreaterThan(
      text.indexOf("Refines:"),
    );
    expect(text.indexOf(REFINED_0288)).toBeLessThan(text.indexOf("## Context"));
  });

  it("carries last-verified 2026-12-19", () => {
    expect(read(ADR_0288)).toMatch(/^last-verified: 2026-12-19$/m);
  });
});

describe("the ADR on feature flagging as a service records the stage record rule of advance", () => {
  it("holds the Refined 2026-12-18 line once, after its Keycloak refinement", () => {
    const text = read(ADR_0291);
    expect(countOf(text, REFINED_0291)).toBe(1);
    expect(text).toContain(`\n\n${REFINED_0291}\n\n`);
    expect(text.indexOf(REFINED_0291)).toBeGreaterThan(
      text.indexOf(KEYCLOAK_0291),
    );
    expect(text.indexOf(REFINED_0291)).toBeLessThan(text.indexOf("## Context"));
  });

  it("carries a last-verified date of 2026-12-18 or later", () => {
    const date = read(ADR_0291).match(
      /^last-verified: (\d{4}-\d{2}-\d{2})$/m,
    )?.[1];
    expect(date).toBeDefined();
    expect((date ?? "") >= "2026-12-18").toBe(true);
  });
});

describe("the flag service plan records the stage record fields and the live-run record", () => {
  it("lists source and reference among the fields of a stage record in Step 9, and names the reference", () => {
    const text = read(PLAN);
    expect(countOf(text, STEP_9_STAGE_RECORD)).toBe(1);
    expect(text).not.toContain(
      "It holds the stage, the digest, the verdict, the counts of treated",
    );
  });

  it("posts the live-run record as a stage 0 record, after the baseline, as item 4 of Step 7", () => {
    const text = read(PLAN);
    expect(countOf(text, STEP_7_ITEM_4)).toBe(1);
    expect(text).not.toContain("  4. Post the live-run record.\n");
  });
});
