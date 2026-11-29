import { describe, expect, it, vi } from "vitest";
import type { IdeaRecord, IdeaRepository } from "../idea/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

/** An idea file with one `## Outcome` section built from its field lines. */
function ideaWith(fields: string[]): string {
  return [
    "# Idea",
    "",
    "## Outcome",
    "",
    ...fields,
    "",
    "The summary after the field block is free text.",
    "",
  ].join("\n");
}

/** A repository over the given idea files, keyed by idea number. */
function repoOf(files: Record<string, string>): IdeaRepository {
  const records = Object.keys(files).map(
    (number) => ({ number, path: `docs/ideas/${number}.md` }) as IdeaRecord,
  );
  return {
    list: vi.fn().mockResolvedValue(records),
    source: vi.fn((record: IdeaRecord) =>
      Promise.resolve(files[record.number] ?? ""),
    ),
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
    const proofs = await verificationProofs(
      repoOf({ "0012": ideaWith(CONFIRMED) }),
    );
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
        "0001": ideaWith(
          CONFIRMED.map((line) =>
            line === "- Result: confirmed" ? "- Result: refuted" : line,
          ),
        ),
        "0002": ideaWith(
          CONFIRMED.map((line) =>
            line === "- Result: confirmed" ? "- Result: inconclusive" : line,
          ),
        ),
        "0003": ideaWith(
          CONFIRMED.map((line) =>
            line === "- Kind: verification" ? "- Kind: research" : line,
          ),
        ),
        "0004": "# Idea\n\nNo outcome has been recorded.\n",
      }),
    );
    expect(proofs).toEqual([]);
  });

  it("leaves out a confirmed outcome with no flag, or whose recorded date is not a day", async () => {
    const proofs = await verificationProofs(
      repoOf({
        "0005": ideaWith(
          CONFIRMED.filter((line) => !line.startsWith("- Flag")),
        ),
        "0006": ideaWith(
          CONFIRMED.map((line) =>
            line.startsWith("- Recorded") ? "- Recorded: last week" : line,
          ),
        ),
      }),
    );
    expect(proofs).toEqual([]);
  });
});
