import { describe, expect, it } from "vitest";
import { parseIdea } from "../idea/index.js";
import { pickActivationProof, type OutcomeRecords } from "../flag/index.js";
import { activationGate } from "./activation-gate.js";
import { activationCheck } from "./activation.js";
import { entryPair, input } from "./activation.fixtures.js";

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

function checkOf(repo: OutcomeRecords, idea: string, clearance = ACCEPT) {
  return activationCheck(
    input({
      outcomes: repo,
      records: entryPair(idea),
      clearance,
      nonprodAccepted: ACCEPT,
    }),
  );
}

describe("the check names the rerun, not an outcome of a failed shared run", () => {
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
    { number: "0103", environment: "vps", source: "live-run", run: "run-8" },
  );

  it("accepts an entry that names the rerun", async () => {
    expect((await checkOf(repo, "0103")).refusals).toEqual([]);
  });

  it("refuses an entry that names the first confirmed outcome, and names the rerun", async () => {
    expect((await checkOf(repo, "0101")).refusals.join("\n")).toContain(
      "names proof 0101, but the confirmed outcome on the head is 0103",
    );
  });
});

describe("the check names the clearance when the first outcome shares a failed run", () => {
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
    {
      number: "0103",
      environment: "local",
      source: "release-gate-clearance",
    },
  );

  it("accepts an entry that names the clearance, when the first outcome shares a run with a refuted record", async () => {
    expect((await checkOf(repo, "0103")).refusals).toEqual([]);
  });

  it("refuses an entry that names the first confirmed outcome, and names the clearance", async () => {
    expect((await checkOf(repo, "0101")).refusals.join("\n")).toContain(
      "names proof 0101, but the confirmed outcome on the head is 0103",
    );
  });
});

describe("the check refuses a flip whose only confirmed outcome shares a run with a refuted record", () => {
  it("refuses an entry that names that confirmed outcome, when no proof counts", async () => {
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
    expect((await checkOf(repo, "0101")).refusals.join("\n")).toContain(
      "names proof 0101, but no proof counts on the head",
    );
  });
});

describe("the check accepts a flip proven by a clearance alone", () => {
  it("accepts an entry that names the clearance when no live run counts", async () => {
    const repo = recordsOf({
      number: "0103",
      environment: "local",
      source: "release-gate-clearance",
    });
    expect((await checkOf(repo, "0103")).refusals).toEqual([]);
  });
});

describe("the check keeps a flip refused when no valid proof remains", () => {
  it("refuses an entry that names a clearance the main branch does not accept", async () => {
    const repo = recordsOf({
      number: "0103",
      environment: "local",
      source: "release-gate-clearance",
    });
    expect((await checkOf(repo, "0103", REFUSE)).refusals.join("\n")).toContain(
      "No confirmed verification outcome of in-cluster-ca in vps",
    );
  });
});

describe("the check names the nonprod outcome before the local clearance", () => {
  const repo = recordsOf(
    { number: "0101", environment: "nonprod", source: "live-run" },
    {
      number: "0103",
      environment: "local",
      source: "release-gate-clearance",
    },
  );

  it("accepts an entry that names the nonprod outcome, as the flag activate pick does", async () => {
    expect((await checkOf(repo, "0101")).refusals).toEqual([]);
  });

  it("refuses an entry that names the local clearance, and names the nonprod outcome", async () => {
    expect((await checkOf(repo, "0103")).refusals.join("\n")).toContain(
      "names proof 0103, but the confirmed outcome on the head is 0101",
    );
  });
});

describe("activationGate and the flag pick each name a proof for the same records", () => {
  const sets: Array<[string, OutcomeRecords, string, string]> = [
    [
      "a confirmed outcome beside a clearance",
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
      "0101",
      "0103",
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
      "0103",
      "0101",
    ],
  ];

  it.each(sets)(
    "for %s, names the judge's proof and the flag's proof",
    async (_name, repo, judge, flag) => {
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
      expect(onCheck.proof?.idea).toBe(judge);
      expect(onFlag.proof?.idea).toBe(flag);
    },
  );
});
