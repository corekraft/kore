import { describe, expect, it, vi } from "vitest";
import { parseIdea } from "../idea/index.js";
import { activationCheck } from "./activation.js";
import type { OverlayPair } from "./activation-rule.js";
import { entryPair, file, input, VPS, vpsPair } from "./activation.fixtures.js";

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

describe("the missing-entry audit tells the owner which run name the gate accepts", () => {
  it("names a run name that no refuted or inconclusive outcome names, when no proof counts", async () => {
    const result = await activationCheck(
      input({
        files: [file(VPS)],
        outcomes: outcomesOf(...NO_RERUN_CASE),
        records: undefined,
      }),
    );
    expect(result.entryAudits?.join(" ")).toContain(
      "under a run name that no refuted or inconclusive outcome names",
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
    expect(result.entryAudits?.join(" ")).toContain(
      "is a production overlay, and no proof counts on the head, so",
    );
    expect(result.entryAudits?.join(" ")).toContain(
      "Refused: docs/ideas/0101-proof.md: shared run run-7 failed, because other-flag is refuted in docs/ideas/0102-proof.md; run each flag again under a new run name.",
    );
    expect(result.entryAudits?.join(" ")).toContain(
      "Record a proof that counts before adding the entry",
    );
    expect(result.entryAudits?.join(" ")).not.toContain("whose proof is 0101");
  });

  it("accepts the entry the audit asks for once a rerun counts, and reports no missing entry", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesOf(...RERUN_CASE),
        records: entryPair("0103"),
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
    expect(result.entryAudits).toBeUndefined();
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

const CONTEXT = "kore-vps";

function withContext(pair: OverlayPair, kubeContext: string): OverlayPair {
  return {
    ...pair,
    before: { ...pair.before, kubeContext },
    after: { ...pair.after, kubeContext },
  };
}

const contextFirst = [
  { number: "0101", environment: CONTEXT, source: "live-run" },
  { number: "0102", environment: "vps", source: "live-run" },
] satisfies Outcome[];

describe("an activation entry names the proof that flag activate picks, when the overlay has a kube context", () => {
  it("accepts an entry that names the earlier proof under the kube context name, as the flag activate pick does", async () => {
    const result = await activationCheck(
      input({
        overlays: [withContext(vpsPair(true), CONTEXT)],
        outcomes: outcomesOf(...contextFirst),
        records: entryPair("0101"),
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });

  it("refuses an entry that names the later proof under the overlay name, which flag activate does not pick", async () => {
    const result = await activationCheck(
      input({
        overlays: [withContext(vpsPair(true), CONTEXT)],
        outcomes: outcomesOf(...contextFirst),
        records: entryPair("0102"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "names proof 0102, but the confirmed outcome on the head is 0101",
    );
  });
});

describe("an activation entry names the proof that flag activate picks, when every overlay at the head claims the kube context", () => {
  it("refuses the kube context name when a second overlay that is not changed claims the same context", async () => {
    const result = await activationCheck(
      input({
        overlays: [withContext(vpsPair(true), CONTEXT)],
        environments: async () => [
          { environment: "vps", kubeContext: CONTEXT },
          { environment: "nonprod", kubeContext: CONTEXT },
        ],
        outcomes: outcomesOf(...contextFirst),
        records: entryPair("0101"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "names proof 0101, but the confirmed outcome on the head is 0102",
    );
  });

  it("refuses the kube context name when an overlay that is not changed is named by it", async () => {
    const result = await activationCheck(
      input({
        overlays: [withContext(vpsPair(true), CONTEXT)],
        environments: async () => [
          { environment: "vps", kubeContext: CONTEXT },
          { environment: CONTEXT, kubeContext: "other-context" },
        ],
        outcomes: outcomesOf(...contextFirst),
        records: entryPair("0101"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "names proof 0101, but the confirmed outcome on the head is 0102",
    );
  });

  it("refuses the entry, naming the overlays and the repair, when the overlays at the head cannot be read", async () => {
    const message =
      "The environment overlays cannot be listed at infra/environments on the head: gh api failed. Check gh auth status, then rerun.";
    const result = await activationCheck(
      input({
        overlays: [withContext(vpsPair(true), CONTEXT)],
        environments: async () => {
          throw new Error(message);
        },
        outcomes: outcomesOf(...contextFirst),
        records: entryPair("0101"),
      }),
    );
    const refusal = `in-cluster-ca in vps: the run gate cannot be read: ${message.replace(/\.$/, "")}. Fix the source that the error names, then rerun`;
    expect(result).toEqual({ flips: [], refusals: [refusal] });
  });
});

describe("an activation entry names the proof that the shared pick names, when a record cannot be read", () => {
  it("says how to fix an unreadable record that the run gate reads", async () => {
    const readable = outcomesOf(
      { number: "0100", environment: "vps", source: "live-run" },
      { number: "0101", environment: "vps", source: "live-run" },
    );
    const result = await activationCheck(
      input({
        outcomes: {
          list: readable.list,
          source: vi.fn(async (record: { path: string }) => {
            if (record.path === "docs/ideas/0101-proof.md") {
              throw new Error("GitHub returned 502 for 0101");
            }
            return readable.source(record);
          }),
        },
        records: entryPair("0100"),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "the run gate cannot be read: GitHub returned 502 for 0101. Fix the source that the error names, then rerun",
    );
  });
});
