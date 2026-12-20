import { describe, expect, it } from "vitest";
import {
  MANDATES,
  mandatesOf,
  type MandateSource,
  type MandateAnswers,
} from "./mandates.js";

const OBSERVED = "2026-12-19T10:00:00Z";
const COMMIT_A = "a".repeat(40);
const COMMIT_B = "b".repeat(40);

function sourceOf(answers: MandateAnswers): MandateSource {
  return {
    hasLabel: async (label) => answers.labels[label] ?? null,
    issueCount: async (label) => answers.issues[label] ?? null,
    openPulls: async (label) => answers.pulls[label] ?? null,
    lastMergedAt: async (label) => answers.merged[label] ?? null,
    branchHead: async (repo, branch) =>
      answers.heads[`${repo}@${branch}`] ?? null,
  };
}

function everyAnswer(): MandateAnswers {
  return {
    labels: {
      "tier:now-1": true,
      "product-app-flags": true,
      "tier:now-2": true,
      "tier:now-3": true,
      "tier:next-6": true,
      "mandate:attachments": true,
    },
    issues: {
      "tier:now-1": { closed: 12, total: 15 },
      "product-app-flags": { closed: 3, total: 4 },
      "tier:now-2": { closed: 7, total: 7 },
      "tier:now-3": { closed: 5, total: 9 },
      "tier:next-6": { closed: 4, total: 6 },
      "mandate:attachments": { closed: 2, total: 3 },
    },
    pulls: {
      "tier:now-1": { count: 2, oldestCreatedAt: "2026-12-17T10:00:00Z" },
      "product-app-flags": { count: 0, oldestCreatedAt: null },
      "tier:now-2": { count: 0, oldestCreatedAt: null },
      "tier:now-3": { count: 3, oldestCreatedAt: "2026-12-18T10:00:00Z" },
      "tier:next-6": { count: 1, oldestCreatedAt: "2026-12-18T12:00:00Z" },
      "mandate:attachments": {
        count: 1,
        oldestCreatedAt: "2026-12-19T08:00:00Z",
      },
    },
    merged: {
      "tier:now-1": "2026-12-18T09:30:00Z",
      "product-app-flags": "none",
      "tier:now-2": "2026-12-10T12:00:00Z",
      "tier:now-3": "2026-12-17T16:45:00Z",
      "tier:next-6": "2026-12-16T08:00:00Z",
      "mandate:attachments": "2026-12-18T14:00:00Z",
    },
    heads: {
      "corekraft/undercurrent@main": COMMIT_B,
    },
  };
}

function rowNamed(rows: Awaited<ReturnType<typeof mandatesOf>>, name: string) {
  const row = rows.find((candidate) => candidate.name === name);
  if (row === undefined) {
    throw new Error(`no row named ${name}`);
  }
  return row;
}

const UNKNOWN_FACTS = {
  tickets: { closed: "unknown", total: "unknown" },
  openPulls: "unknown",
  oldestOpenPullHours: "unknown",
  lastMergedAt: "unknown",
} as const;

const EXPECTED_ROWS = [
  {
    name: "Undercurrent",
    label: "tier:now-1",
    tickets: { closed: 12, total: 15 },
    openPulls: 2,
    oldestOpenPullHours: 48,
    lastMergedAt: "2026-12-18T09:30:00Z",
    release: { nonprodCommit: COMMIT_A, mainHead: COMMIT_B, behind: true },
  },
  {
    name: "feature flags",
    label: "product-app-flags",
    tickets: { closed: 3, total: 4 },
    openPulls: 0,
    oldestOpenPullHours: "none",
    lastMergedAt: "none",
  },
  {
    name: "attachments",
    label: "mandate:attachments",
    tickets: { closed: 2, total: 3 },
    openPulls: 1,
    oldestOpenPullHours: 2,
    lastMergedAt: "2026-12-18T14:00:00Z",
  },
  {
    name: "identities",
    label: "tier:next-6",
    tickets: { closed: 4, total: 6 },
    openPulls: 1,
    oldestOpenPullHours: 22,
    lastMergedAt: "2026-12-16T08:00:00Z",
  },
  {
    name: "names",
    label: "tier:now-2",
    tickets: { closed: 7, total: 7 },
    openPulls: 0,
    oldestOpenPullHours: "none",
    lastMergedAt: "2026-12-10T12:00:00Z",
  },
  {
    name: "data",
    label: "tier:now-3",
    tickets: { closed: 5, total: 9 },
    openPulls: 3,
    oldestOpenPullHours: 24,
    lastMergedAt: "2026-12-17T16:45:00Z",
  },
  { name: "prod-path", label: "tier:now-4", ...UNKNOWN_FACTS },
  {
    name: "agent runtime",
    label: "product-agent-runtime",
    ...UNKNOWN_FACTS,
  },
  { name: "products", label: "uc-products", ...UNKNOWN_FACTS },
  { name: "lanes", label: "product-lanes", ...UNKNOWN_FACTS },
];

describe("the mandates section", () => {
  it("builds one exact row for each mandate from the GitHub answers", async () => {
    const rows = await mandatesOf({
      source: sourceOf(everyAnswer()),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    expect(rows).toEqual(EXPECTED_ROWS);
  });

  it("shows unknown, never zero, for a count that GitHub cannot answer", async () => {
    const answers = everyAnswer();
    delete answers.issues["tier:now-3"];
    delete answers.pulls["tier:now-3"];

    const row = rowNamed(
      await mandatesOf({
        source: sourceOf(answers),
        observedAt: OBSERVED,
        releaseCommit: COMMIT_A,
      }),
      "data",
    );

    expect(row.tickets).toEqual({ closed: "unknown", total: "unknown" });
    expect(row.openPulls).toBe("unknown");
    expect(row.oldestOpenPullHours).toBe("unknown");
    expect(row.label).toBe("tier:now-3");
  });

  it("shows unknown for a label that the tracker does not have", async () => {
    const answers = everyAnswer();
    answers.labels["tier:now-2"] = false;
    answers.issues["tier:now-2"] = { closed: 0, total: 0 };

    const row = rowNamed(
      await mandatesOf({
        source: sourceOf(answers),
        observedAt: OBSERVED,
        releaseCommit: COMMIT_A,
      }),
      "names",
    );

    expect(row.label).toBe("unknown");
    expect(row.tickets).toEqual({ closed: "unknown", total: "unknown" });
    expect(row.lastMergedAt).toBe("unknown");
  });

  it("ages the oldest open pull request in whole hours from the observed time", async () => {
    const rows = await mandatesOf({
      source: sourceOf(everyAnswer()),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    expect(rowNamed(rows, "data").oldestOpenPullHours).toBe(24);
    expect(rowNamed(rows, "Undercurrent").oldestOpenPullHours).toBe(48);
  });
});

describe("the tier labels of the rows", () => {
  it("gives the identities row the tier label of the access grants tickets", async () => {
    const row = rowNamed(
      await mandatesOf({
        source: sourceOf(everyAnswer()),
        observedAt: OBSERVED,
        releaseCommit: COMMIT_A,
      }),
      "identities",
    );

    expect(row.label).toBe("tier:next-6");
    expect(row.tickets).toEqual({ closed: 4, total: 6 });
  });

  it("shows the attachments row unknown, with no count, while GitHub has no mandate:attachments label", async () => {
    const answers = everyAnswer();
    answers.labels["mandate:attachments"] = false;

    const rows = await mandatesOf({
      source: sourceOf(answers),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    expect(rowNamed(rows, "attachments")).toEqual({
      name: "attachments",
      label: "unknown",
      ...UNKNOWN_FACTS,
    });
  });
});

describe("the release facts and the names of the mandates", () => {
  it("marks the release current when the nonprod commit is the main head", async () => {
    const rows = await mandatesOf({
      source: sourceOf(everyAnswer()),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_B,
    });

    expect(rowNamed(rows, "Undercurrent").release?.behind).toBe(false);
  });

  it("marks the release behind as unknown when the main head is unknown", async () => {
    const answers = everyAnswer();
    delete answers.heads["corekraft/undercurrent@main"];

    const rows = await mandatesOf({
      source: sourceOf(answers),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    expect(rowNamed(rows, "Undercurrent").release).toEqual({
      nonprodCommit: COMMIT_A,
      mainHead: "unknown",
      behind: "unknown",
    });
  });

  it("shows the release unknown when the release record cannot be read", async () => {
    const rows = await mandatesOf({
      source: sourceOf(everyAnswer()),
      observedAt: OBSERVED,
      releaseCommit: null,
    });

    expect(rowNamed(rows, "Undercurrent").release).toEqual({
      nonprodCommit: "unknown",
      mainHead: COMMIT_B,
      behind: "unknown",
    });
  });

  it("gives the release facts only to the Undercurrent row", async () => {
    const rows = await mandatesOf({
      source: sourceOf(everyAnswer()),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    const withRelease = rows.filter((row) => "release" in row);
    expect(withRelease.map((row) => row.name)).toEqual(["Undercurrent"]);
  });
});

describe("the names and labels of the mandate rows", () => {
  it("names the ten mandates in the fixed order", () => {
    expect(MANDATES.map((mandate) => mandate.name)).toEqual([
      "Undercurrent",
      "feature flags",
      "attachments",
      "identities",
      "names",
      "data",
      "prod-path",
      "agent runtime",
      "products",
      "lanes",
    ]);
  });

  it("labels the lanes row with the product-lanes label", () => {
    const byName = new Map(MANDATES.map((mandate) => [mandate.name, mandate]));
    expect(byName.get("lanes")).toEqual({
      name: "lanes",
      label: "product-lanes",
      release: false,
    });
  });

  it("labels the agent runtime and products rows with their own labels", () => {
    const byName = new Map(MANDATES.map((mandate) => [mandate.name, mandate]));
    expect(byName.get("agent runtime")).toEqual({
      name: "agent runtime",
      label: "product-agent-runtime",
      release: false,
    });
    expect(byName.get("products")).toEqual({
      name: "products",
      label: "uc-products",
      release: false,
    });
  });
});
