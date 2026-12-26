import { describe, expect, it, vi } from "vitest";
import { parseIdea } from "../idea/index.js";
import { activationCheck } from "./activation.js";
import type { OverlayPair } from "./activation-rule.js";
import { input, VPS } from "./activation.fixtures.js";

interface Outcome {
  number: string;
  flag?: string;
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
    "- Environment: vps",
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

const flipIn = (flipped: boolean): OverlayPair => ({
  environment: "vps",
  path: VPS,
  before: { features: { "in-cluster-ca": false }, production: false },
  after: { features: { "in-cluster-ca": flipped }, production: false },
});

const liveRun: Outcome = {
  number: "0100",
  source: "live-run",
  run: "run-7",
};
const failedRun: Outcome = {
  number: "0102",
  flag: "other-flag",
  result: "refuted",
  source: "live-run",
  run: "run-7",
};

describe("activation check takes a flip on a proof that shares its run with another record", () => {
  it("refuses an entry that names that proof when no proof counts, and names the shared run under the proof-run item", async () => {
    const result = await activationCheck(
      input({
        overlays: [flipIn(true)],
        outcomes: outcomesOf(liveRun, failedRun),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("no proof counts on the head");
    expect(result.runAudits).toEqual([
      expect.stringContaining("shared run run-7 failed"),
    ]);
  });

  it("says how to fix an unreadable record that the run gate reads, in the run audit", async () => {
    const otherFlag: Outcome = {
      number: "0103",
      flag: "other-flag",
      source: "live-run",
      run: "run-9",
    };
    const readable = outcomesOf(liveRun, otherFlag);
    const result = await activationCheck(
      input({
        overlays: [flipIn(true)],
        outcomes: {
          list: readable.list,
          source: vi.fn(async (record: { path: string }) => {
            if (record.path === "docs/ideas/0103-proof.md") {
              throw new Error("GitHub returned 502 for 0103");
            }
            return readable.source(record);
          }),
        },
      }),
    );
    expect(result.runAudits).toEqual([
      expect.stringContaining(
        "the run gate cannot be read: GitHub returned 502 for 0103. Fix the unreadable outcome record or clearance that the error names, then rerun",
      ),
    ]);
  });
});

describe("activation check reports nothing under the proof-run item when the run did not fail", () => {
  it("accepts the flip with no run audit", async () => {
    const result = await activationCheck(
      input({ overlays: [flipIn(true)], outcomes: outcomesOf(liveRun) }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.runAudits).toBeUndefined();
  });
});

describe("activation check keeps refusing a flip with no confirmed outcome", () => {
  it("refuses the flip and reports no run audit", async () => {
    const result = await activationCheck(
      input({
        overlays: [flipIn(true)],
        outcomes: outcomesOf(failedRun),
      }),
    );
    expect(result.refusals).toEqual([
      expect.stringContaining("No confirmed verification outcome"),
    ]);
    expect(result.runAudits).toBeUndefined();
  });
});
