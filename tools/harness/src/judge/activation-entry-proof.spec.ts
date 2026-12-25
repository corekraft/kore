import { describe, expect, it, vi } from "vitest";
import { parseIdea } from "../idea/index.js";
import { activationCheck } from "./activation.js";
import { entryPair, file, input, VPS } from "./activation.fixtures.js";

interface Outcome {
  number: string;
  flag?: string;
  environment: string;
  result?: string;
  source: string;
  run?: string;
}

function textOf(outcome: Outcome): string {
  return [
    "---",
    "summary: proof",
    "hypothesis: a hypothesis",
    "expected-outcome: the expected result",
    "measurement: a measurement",
    "safety-pattern: feature-flagged",
    "date: 2026-12-09",
    "outcome: confirmed",
    "---",
    "",
    `# Idea ${outcome.number}: proof`,
    "",
    "## Outcome",
    "",
    `- Result: ${outcome.result ?? "confirmed"}`,
    "- Kind: verification",
    `- Source: ${outcome.source}`,
    `- Flag: ${outcome.flag ?? "in-cluster-ca"}`,
    `- Environment: ${outcome.environment}`,
    ...(outcome.run === undefined ? [] : [`- Run: ${outcome.run}`]),
    "- Recorded: 2026-12-09",
    "",
  ].join("\n");
}

function outcomesOf(...outcomes: Outcome[]) {
  const texts = new Map(
    outcomes.map((o) => [`docs/ideas/${o.number}-proof.md`, textOf(o)]),
  );
  const records = [...texts].map(([path, text]) => parseIdea(path, text));
  return {
    list: vi.fn(async () => records),
    source: vi.fn(
      async (record: { path: string }) => texts.get(record.path) ?? "",
    ),
  };
}

const RERUN_CASE = [
  { number: "0101", environment: "vps", source: "live-run", run: "run-7" },
  {
    number: "0102",
    flag: "other-flag",
    environment: "vps",
    result: "refuted",
    source: "live-run",
    run: "run-7",
  },
  { number: "0103", environment: "vps", source: "live-run", run: "run-8" },
] satisfies Outcome[];

const NO_RERUN_CASE = RERUN_CASE.slice(0, 2);

describe("an activation entry names the proof that the shared pick names", () => {
  it("refuses an entry that names a proof whose run is shared with a refuted record, while a rerun counts", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesOf(...RERUN_CASE),
        records: entryPair("0101"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "names proof 0101, but the confirmed outcome on the head is 0103",
    );
  });

  it("accepts an entry that names the rerun", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesOf(...RERUN_CASE),
        records: entryPair("0103"),
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });

  it("refuses an entry that names a proof whose run is shared with a refuted record, when no proof counts", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesOf(...NO_RERUN_CASE),
        records: entryPair("0101"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "names proof 0101, but no proof counts on the head",
    );
  });
});

describe("an activation entry names the proof that the shared pick names, with no entry and beside a clearance", () => {
  it("accepts a flip with no entry, and reports the run audit and the missing entry", async () => {
    const result = await activationCheck(
      input({
        files: [file(VPS)],
        outcomes: outcomesOf(...NO_RERUN_CASE),
        records: undefined,
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
    expect(result.runAudits).toHaveLength(1);
    expect(result.entryAudits?.join(" ")).toContain("whose proof is 0101");
  });

  it("names the rerun in the missing-entry audit when a rerun counts", async () => {
    const result = await activationCheck(
      input({
        files: [file(VPS)],
        outcomes: outcomesOf(...RERUN_CASE),
        records: undefined,
      }),
    );
    expect(result.entryAudits?.join(" ")).toContain("whose proof is 0103");
  });

  it("accepts an entry that names the nonprod proof beside a local clearance, as the flag activate pick does", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesOf(
          {
            number: "0101",
            environment: "nonprod",
            source: "live-run",
          },
          {
            number: "0103",
            environment: "local",
            source: "release-gate-clearance",
          },
        ),
        records: entryPair("0101"),
        clearance: vi.fn(async () => true),
        nonprodAccepted: vi.fn(async () => true),
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });
});
