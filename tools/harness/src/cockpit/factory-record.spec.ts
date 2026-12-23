import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  factoryRecordOf,
  type FactoryParts,
  type MainRun,
} from "./factory-record.js";
import { hostRowsOf, waitingOf } from "./factory-sources.js";

vi.mock("./factory-sources.js", () => ({
  hostRowsOf: vi.fn(),
  waitingOf: vi.fn(),
}));

const AT = "2026-03-04T10:00:00.000Z";
const REPO = "https://github.com/corekraft/kore";

const OLD_FULL = "2026-03-01T09:00:00Z";
const NEW_PUSH = "2026-03-04T09:30:00Z";
const LATER = "2026-03-05T09:30:00Z";

const run = (
  databaseId: number,
  conclusion: string | null = "success",
  updatedAt: string = AT,
): MainRun => ({
  databaseId,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  updatedAt,
});

const WAITING = {
  owner: [{ text: "invented item", url: `${REPO}/issues/7` }],
  titles: ["invented item with its whole title"],
};

const HOSTS = [{ host: "kore-agent-runner", live: 1, working: 0 }];

const tier = (name: string, totalCount: number) => ({
  name,
  issues: { totalCount },
});

const PARTS: FactoryParts = {
  observedAt: AT,
  main: {
    headSha: "1c0bde3f".repeat(5),
    fullRuns: [run(11, "failure"), run(21)],
    pushRuns: [run(22)],
  },
  envs: { nonprod: "unknown", prod: "up" },
  latestRelease: { tagName: "v9.8.0", publishedAt: "2026-03-03T21:00:00Z" },
  waiting: [
    {
      title: "invented item",
      url: `${REPO}/issues/7`,
      state: "OPEN",
      labels: { nodes: [] },
    },
  ],
  totals: {
    openPulls: 7,
    openPullsOver2h: 2,
    merged24h: 31,
    tierLabels: [
      ...["factory-1", "next-10", "next-2", "now-1", "aside-1"].map((name, i) =>
        tier(`tier:${name}`, i + 1),
      ),
      tier("tier:later-1", 0),
      tier("tiers-note", 9),
    ],
  },
  terminals: [{ id: "t1", state: "live", labels: {}, cwd: "/" }],
  localHost: "kore-agent-runner",
};

const built = (more: Partial<FactoryParts> = {}) => {
  const draft = factoryRecordOf({ ...PARTS, ...more });
  if (typeof draft === "string") {
    throw new Error(draft);
  }
  return draft;
};

const EXPECTED = {
  schemaVersion: 1,
  observedAt: AT,
  main: {
    state: "green",
    fullRun: "21",
    pushRun: "22",
    fullRunUrl: `${REPO}/actions/runs/21`,
    pushRunUrl: `${REPO}/actions/runs/22`,
    fullRunCompletedAt: AT,
    pushRunCompletedAt: AT,
    headSha: "1c0bde3f",
    checkedAt: AT,
  },
  envs: { nonprod: "unknown", prod: "up" },
  release: "v9.8.0 released 2026-03-03",
  owner: WAITING.owner,
  totals: {
    openPulls: 7,
    openPullsOver2h: 2,
    merged24h: 31,
    ticketsByTier: [
      { tier: "now-1", open: 4 },
      { tier: "next-2", open: 3 },
      { tier: "next-10", open: 2 },
      { tier: "factory-1", open: 1 },
      { tier: "aside-1", open: 5 },
    ],
    terminals: HOSTS,
  },
};

beforeEach(() => {
  vi.mocked(waitingOf).mockReturnValue(WAITING);
  vi.mocked(hostRowsOf).mockReturnValue(HOSTS);
});

describe("main in the factory record", () => {
  it.each([
    ["green", [], [run(2)]],
    ["red", [run(1, "failure")], [run(2)]],
    ["unknown", [], [run(2, "cancelled")]],
    ["green", [], [run(2), run(3, "cancelled")]],
    ["green", [], [run(2), run(3, "skipped")]],
    ["green", [run(1, "cancelled")], [run(2)]],
    ["red", [], [run(2, "failure"), run(3, "cancelled")]],
    ["red", [run(1, "failure"), run(4, "cancelled")], [run(2)]],
    ["red", [run(1, "failure"), run(4, "skipped")], [run(2)]],
    ["red", [], [run(2, "timed_out"), run(3, "cancelled")]],
    ["red", [], [run(2, "startup_failure"), run(3, "skipped")]],
    ["green", [run(1, null)], [run(2)]],
    ["green", [], [run(2), run(3, null)]],
    ["red", [], [run(2, "failure"), run(3, null)]],
    ["red", [run(1, "failure"), run(4, null)], [run(2)]],
    ["unknown", [run(1)], []],
    ["unknown", [], [run(3, null)]],
    ["unknown", [], [run(2, "skipped")]],
  ])("says main is %s for full %j and push %j", (state, fullRuns, pushRuns) => {
    const main = { headSha: "a".repeat(40), fullRuns, pushRuns };

    expect(built({ main }).record.main.state).toBe(state);
  });

  it("links the newest completed run of each check while a newer one runs", () => {
    const main = {
      headSha: "a".repeat(40),
      fullRuns: [run(31), run(51, null), run(41)],
      pushRuns: [run(62, null), run(52), run(42)],
    };

    expect(built({ main }).record.main).toMatchObject({
      fullRun: "41",
      pushRun: "52",
      fullRunUrl: `${REPO}/actions/runs/41`,
      pushRunUrl: `${REPO}/actions/runs/52`,
    });
  });

  it("links the newest run with a verdict, not a newer cancelled or skipped one", () => {
    const main = {
      headSha: "a".repeat(40),
      fullRuns: [run(41), run(51, "cancelled"), run(61, "skipped")],
      pushRuns: [run(62, "skipped"), run(52, "failure"), run(72, "cancelled")],
    };

    expect(built({ main }).record.main).toMatchObject({
      fullRun: "41",
      pushRun: "52",
      fullRunUrl: `${REPO}/actions/runs/41`,
      pushRunUrl: `${REPO}/actions/runs/52`,
    });
  });

  it("links no run when each completed run is cancelled or skipped", () => {
    const main = {
      headSha: "a".repeat(40),
      fullRuns: [run(41, "cancelled")],
      pushRuns: [run(52, "skipped")],
    };

    expect(built({ main }).record.main).toMatchObject({
      fullRun: null,
      pushRun: null,
      fullRunUrl: null,
      pushRunUrl: null,
    });
  });
});

describe("the completion time of each run in main", () => {
  it("dates an old full run beside a new push run, each by its own completion time", () => {
    const main = {
      headSha: "a".repeat(40),
      fullRuns: [run(41, "success", OLD_FULL)],
      pushRuns: [run(52, "success", NEW_PUSH)],
    };

    expect(built({ main }).record.main).toMatchObject({
      fullRunCompletedAt: OLD_FULL,
      pushRunCompletedAt: NEW_PUSH,
    });
  });

  it("dates the linked run, not a newer cancelled or skipped one", () => {
    const main = {
      headSha: "a".repeat(40),
      fullRuns: [run(41, "success", OLD_FULL), run(51, "cancelled", LATER)],
      pushRuns: [run(52, "success", NEW_PUSH), run(62, "skipped", LATER)],
    };

    expect(built({ main }).record.main).toMatchObject({
      fullRunCompletedAt: OLD_FULL,
      pushRunCompletedAt: NEW_PUSH,
    });
  });
});

describe("the factory record", () => {
  it("holds main, the environments, the release, the wait and the totals, and the schema accepts it", async () => {
    const { checkSnapshot } = await vi.importActual<{
      checkSnapshot: (schema: unknown, text: string) => unknown[];
    }>("../../../../apps/undercurrent/schema/check.mjs");
    const schema = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../apps/undercurrent/schema/factory-record.schema.json",
      ),
      "utf8",
    );

    const { record, texts } = built();

    expect(record).toEqual(EXPECTED);
    expect(checkSnapshot(JSON.parse(schema), JSON.stringify(record))).toEqual(
      [],
    );
    expect(texts).toEqual(
      expect.arrayContaining([
        ["$.owner[0].text", WAITING.titles[0]],
        ["$.release", EXPECTED.release],
        ["$.totals.ticketsByTier[0].tier", "now-1"],
        ["$.totals.terminals[0].host", "kore-agent-runner"],
      ]),
    );
  });

  it("sends null for a run, a head and a release that it does not know", () => {
    const main = { headSha: null, fullRuns: [], pushRuns: [] };

    const { record } = built({ main, latestRelease: null });

    expect(record.release).toBeNull();
    expect(record.main).toMatchObject({
      state: "unknown",
      fullRun: null,
      pushRun: null,
      fullRunUrl: null,
      pushRunUrl: null,
      fullRunCompletedAt: null,
      pushRunCompletedAt: null,
      headSha: null,
    });
  });

  it("sends the first 20 tiers in the order of the tiers", () => {
    const tierLabels = Array.from({ length: 21 }, (_, i) =>
      tier(`tier:now-${21 - i}`, 1),
    );

    const { record } = built({ totals: { ...PARTS.totals, tierLabels } });

    expect(record.totals.ticketsByTier.map((each) => each.tier)).toEqual(
      Array.from({ length: 20 }, (_, i) => `now-${i + 1}`),
    );
  });

  it("takes the wait from the allowed sources only, and the hosts with their labels", () => {
    built();

    expect(waitingOf).toHaveBeenCalledWith(PARTS.waiting);
    expect(hostRowsOf).toHaveBeenCalledWith(PARTS.terminals, PARTS.localHost);
  });

  it("builds nothing when a waiting item is from another source", () => {
    vi.mocked(waitingOf).mockReturnValue("another source");

    expect(factoryRecordOf(PARTS)).toBe("another source");
  });
});
