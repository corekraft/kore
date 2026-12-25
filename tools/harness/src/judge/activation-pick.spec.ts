import { describe, expect, it } from "vitest";
import { parseIdea } from "../idea/index.js";
import { pickActivationProof, type OutcomeRecords } from "../flag/index.js";
import { activationGate } from "./activation-gate.js";

const FLAG = "in-cluster-ca";

interface Outcome {
  number: string;
  flag?: string;
  environment: string;
  result?: string;
  source: string;
  run?: string;
}

function outcomeText(outcome: Outcome): string {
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
    `- Flag: ${outcome.flag ?? FLAG}`,
    `- Environment: ${outcome.environment}`,
    ...(outcome.run === undefined ? [] : [`- Run: ${outcome.run}`]),
    "- Recorded: 2026-12-09",
    "",
  ].join("\n");
}

function recordsOf(...outcomes: Outcome[]): OutcomeRecords {
  const texts = new Map(
    outcomes.map((o) => [`docs/ideas/${o.number}-proof.md`, outcomeText(o)]),
  );
  const records = [...texts].map(([path, text]) => parseIdea(path, text));
  return {
    list: async () => records,
    source: async (record) => texts.get(record.path) ?? "",
  };
}

const ACCEPT = async () => true;

describe("activationGate picks the proof that pickActivationProof picks for the same environment names", () => {
  const sets: Array<[string, OutcomeRecords]> = [
    [
      "a failed run beside a clearance",
      recordsOf(
        {
          number: "0101",
          environment: "vps",
          source: "live-run",
          run: "run-7",
        },
        {
          number: "0102",
          flag: "other-flag",
          environment: "vps",
          result: "refuted",
          source: "live-run",
          run: "run-7",
        },
        {
          number: "0103",
          environment: "local",
          source: "release-gate-clearance",
        },
      ),
    ],
    [
      "a nonprod record and a local clearance",
      recordsOf(
        { number: "0101", environment: "nonprod", source: "live-run" },
        {
          number: "0103",
          environment: "local",
          source: "release-gate-clearance",
        },
      ),
    ],
  ];

  it.each(sets)("names one proof for %s", async (_name, repo) => {
    const onCheck = await activationGate(repo, {
      flag: FLAG,
      environment: "vps",
      release: undefined,
      production: true,
      accepted: ACCEPT,
      nonprodAccepted: ACCEPT,
    });
    const onFlag = await pickActivationProof(repo, FLAG, "vps", "vps", {
      release: undefined,
      production: true,
      nonprodAccepted: ACCEPT,
      clearance: ACCEPT,
    });
    expect(onCheck.proof).toBeDefined();
    expect(onCheck.proof?.idea).toBe(onFlag.proof?.idea);
  });
});
