import { describe, expect, it } from "vitest";
import { parseIdea } from "../idea/index.js";
import type { OutcomeRecords } from "../flag/index.js";
import { proofRunAudit } from "./proof-run-audit.js";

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
const REFUSE = async () => false;
const target = (clearance: () => Promise<boolean>) => ({
  flag: FLAG,
  environment: "vps",
  release: undefined,
  production: true,
  accepted: clearance,
  nonprodAccepted: REFUSE,
});

describe("proofRunAudit reports a proof the judge accepts and the run gate refuses", () => {
  it("names the failed run when the only proof shares it and no clearance counts", async () => {
    const repo = recordsOf(
      { number: "0101", environment: "vps", source: "live-run", run: "run-7" },
      {
        number: "0102",
        flag: "other-flag",
        environment: "vps",
        result: "refuted",
        source: "live-run",
        run: "run-7",
      },
    );
    expect(await proofRunAudit(repo, target(REFUSE))).toContain(
      "shared run run-7 failed",
    );
  });

  it("reports nothing when the run gate accepts the proof the judge names", async () => {
    const repo = recordsOf({
      number: "0101",
      environment: "vps",
      source: "live-run",
      run: "run-7",
    });
    expect(await proofRunAudit(repo, target(ACCEPT))).toBeUndefined();
  });

  it("reports nothing when the judge names no proof", async () => {
    const repo = recordsOf({
      number: "0101",
      flag: "other-flag",
      environment: "vps",
      result: "refuted",
      source: "live-run",
      run: "run-7",
    });
    expect(await proofRunAudit(repo, target(REFUSE))).toBeUndefined();
  });
});
