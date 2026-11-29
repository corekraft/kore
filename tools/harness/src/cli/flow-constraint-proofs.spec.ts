import { describe, expect, it, vi } from "vitest";
import {
  outcomeSection,
  type IdeaRecord,
  type IdeaRepository,
} from "../idea/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

// The idea domain cuts the outcome section out of an idea file; that cut is stubbed, so these specs test only how the proofs are read from the section's fields.
vi.mock("../idea/index.js", () => ({ outcomeSection: vi.fn() }));

/** An outcome section built from its field lines, under its heading, as outcomeSection cuts it. */
function sectionOf(fields: string[]): string {
  return [
    "## Outcome",
    "",
    ...fields,
    "",
    "The summary after the field block is free text.",
  ].join("\n");
}

/**
 * A repository over the given ideas, keyed by idea number; an idea mapped to undefined has no outcome.
 * Each idea's text is its number, which the stubbed outcomeSection looks up.
 */
function repoOf(
  outcomes: Record<string, string[] | undefined>,
): IdeaRepository {
  const records = Object.keys(outcomes).map(
    (number) => ({ number, path: `docs/ideas/${number}.md` }) as IdeaRecord,
  );
  vi.mocked(outcomeSection).mockImplementation((text: string) => {
    const fields = outcomes[text];
    return fields === undefined ? undefined : sectionOf(fields);
  });
  return {
    list: vi.fn().mockResolvedValue(records),
    source: vi.fn((record: IdeaRecord) => Promise.resolve(record.number)),
  } as unknown as IdeaRepository;
}

const CONFIRMED = [
  "- Result: confirmed",
  "- Kind: verification",
  "- Source: live-run",
  "- Flag: kore-live",
  "- Environment: kore-vps",
  "- Evidence: run 42",
  "- Recorded: 2026-11-03",
];

describe("verificationProofs: the proofs a flag can be activated on (#2166)", () => {
  it("reads each confirmed verification outcome as the flag and environment it proves, dated at the day it was recorded", async () => {
    const proofs = await verificationProofs(repoOf({ "0012": CONFIRMED }));
    expect(proofs).toEqual([
      {
        idea: "0012",
        flag: "kore-live",
        environment: "kore-vps",
        at: new Date("2026-11-03T00:00:00Z"),
      },
    ]);
  });

  it("leaves out a refuted or inconclusive outcome, a kind that is not verification, and an idea with no outcome", async () => {
    const proofs = await verificationProofs(
      repoOf({
        "0001": CONFIRMED.map((line) =>
          line === "- Result: confirmed" ? "- Result: refuted" : line,
        ),
        "0002": CONFIRMED.map((line) =>
          line === "- Result: confirmed" ? "- Result: inconclusive" : line,
        ),
        "0003": CONFIRMED.map((line) =>
          line === "- Kind: verification" ? "- Kind: research" : line,
        ),
        "0004": undefined,
      }),
    );
    expect(proofs).toEqual([]);
  });

  it("leaves out a confirmed outcome with no flag, or whose recorded date is not a day", async () => {
    const proofs = await verificationProofs(
      repoOf({
        "0005": CONFIRMED.filter((line) => !line.startsWith("- Flag")),
        "0006": CONFIRMED.map((line) =>
          line.startsWith("- Recorded") ? "- Recorded: last week" : line,
        ),
      }),
    );
    expect(proofs).toEqual([]);
  });
});
