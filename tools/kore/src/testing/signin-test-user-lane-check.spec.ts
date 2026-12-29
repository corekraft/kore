import { describe, expect, it } from "vitest";
import { checkLanes } from "../../../../infra/charts/signin-test-user/files/lane-rows.mjs";

const NOW = new Date("2026-12-27T12:00:00Z");
const NAMES = [
  "agent-runtime",
  "identity",
  "lanes",
  "prod-path",
  "secrets",
  "undercurrent",
];
const MINUTE_MS = 60_000;

function postedMinutesAgo(minutes: number): string {
  return new Date(NOW.getTime() - minutes * MINUTE_MS).toISOString();
}

function rowsAgo(minutes: number, names: readonly string[] = NAMES): object[] {
  return names.map((name) => ({
    name,
    asOf: postedMinutesAgo(minutes),
    silent: false,
    blockers: [],
  }));
}

function snapshotOf(lanes: unknown): string {
  return JSON.stringify({ lanes });
}

describe("the lane check: the age of each row", () => {
  it("passes each of six rows that posted less than 30 minutes ago, with its name, state, age and PASS", () => {
    const result = checkLanes({
      snapshotText: snapshotOf(rowsAgo(5)),
      names: NAMES,
      now: NOW,
    });
    expect(result.passed).toBe(true);
    expect(result.lines).toEqual([
      "agent-runtime state=ok age=5min PASS",
      "identity state=ok age=5min PASS",
      "lanes state=ok age=5min PASS",
      "prod-path state=ok age=5min PASS",
      "secrets state=ok age=5min PASS",
      "undercurrent state=ok age=5min PASS",
    ]);
  });

  it("passes a row that has made no post for 30 minutes, prints state=silent and its age, and does not fail the check", () => {
    const result = checkLanes({
      snapshotText: snapshotOf(rowsAgo(30)),
      names: NAMES,
      now: NOW,
    });
    expect(result.passed).toBe(true);
    expect(result.lines[0]).toBe("agent-runtime state=silent age=30min PASS");
  });

  it("passes a row that has made no post for days, and prints its age in whole minutes", () => {
    const result = checkLanes({
      snapshotText: snapshotOf(rowsAgo(2 * 24 * 60 + 7)),
      names: ["agent-runtime"],
      now: NOW,
    });
    expect(result.passed).toBe(true);
    expect(result.lines).toEqual([
      "agent-runtime state=silent age=2887min PASS",
    ]);
  });

  it("passes a row that is 29 minutes and 59 seconds old, because the age is counted in whole minutes under the limit", () => {
    const asOf = new Date(
      NOW.getTime() - (29 * MINUTE_MS + 59_000),
    ).toISOString();
    const rows = [{ name: "agent-runtime", asOf, blockers: [] }];
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: ["agent-runtime"],
      now: NOW,
    });
    expect(result.lines).toEqual(["agent-runtime state=ok age=29min PASS"]);
  });

  it("takes the age from the row's asOf, and ignores any age or silent flag that the answer carries", () => {
    const rows = [
      {
        name: "agent-runtime",
        asOf: postedMinutesAgo(5),
        silent: true,
        age: 999,
        blockers: [],
      },
    ];
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: ["agent-runtime"],
      now: NOW,
    });
    expect(result.lines).toEqual(["agent-runtime state=ok age=5min PASS"]);
  });
});

describe("the lane check: the rows it needs", () => {
  it("fails a missing row by its name, and still reports the other five as PASS", () => {
    const rows = rowsAgo(5).filter(
      (row) => (row as { name: string }).name !== "identity",
    );
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: NAMES,
      now: NOW,
    });
    expect(result.passed).toBe(false);
    expect(result.lines).toContainEqual(
      expect.stringMatching(/^identity state=missing age=unknown FAIL\b/),
    );
    expect(result.lines.filter((line) => line.endsWith(" PASS"))).toHaveLength(
      5,
    );
  });
});

describe("the lane check: the fix for a missing row", () => {
  it("tells the operator the fix for a missing row, on the same line as its FAIL", () => {
    const rows = rowsAgo(5).filter(
      (row) => (row as { name: string }).name !== "identity",
    );
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: NAMES,
      now: NOW,
    });
    expect(result.lines).toContain(
      "identity state=missing age=unknown FAIL. To fix: the cockpit answer holds no row for identity; make that lane post to the cockpit, then run the check again.",
    );
  });

  it("ignores a row whose name is not in the list, so an extra lane changes nothing", () => {
    const rows = [
      ...rowsAgo(5),
      { name: "factory", asOf: postedMinutesAgo(5), blockers: [] },
    ];
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: NAMES,
      now: NOW,
    });
    expect(result.passed).toBe(true);
    expect(result.lines).toHaveLength(6);
  });

  it("shows a row with a blocker as state=blocked, and passes it while it posts", () => {
    const rows = [
      {
        name: "secrets",
        asOf: postedMinutesAgo(5),
        blockers: [{ text: "waits for a decision" }],
      },
    ];
    const result = checkLanes({
      snapshotText: snapshotOf(rows),
      names: ["secrets"],
      now: NOW,
    });
    expect(result.lines).toEqual(["secrets state=blocked age=5min PASS"]);
  });

  it("prints only the name, the state, the age and the result of each row", () => {
    const result = checkLanes({
      snapshotText: snapshotOf(rowsAgo(5)),
      names: NAMES,
      now: NOW,
    });
    for (const line of result.lines) {
      expect(line).toMatch(
        /^[a-z-]+ state=(ok|blocked|silent|missing) age=(\d+min|unknown) (PASS|FAIL)$/,
      );
    }
  });
});

describe("the lane check: an answer it cannot read", () => {
  it("refuses an answer that is not JSON, and names the sign-in container as the place to look", () => {
    expect(() =>
      checkLanes({ snapshotText: "<html>", names: NAMES, now: NOW }),
    ).toThrow(
      "The snapshot is not JSON. The cockpit answer that the sign-in container wrote does not parse; read the log of the sign-in container.",
    );
  });

  it("refuses an answer with no lanes list, and names the flag that adds the list", () => {
    expect(() =>
      checkLanes({
        snapshotText: JSON.stringify({ factory: null }),
        names: NAMES,
        now: NOW,
      }),
    ).toThrow(
      "The snapshot holds no list named lanes. The cockpit adds it only when the flag undercurrent.cockpit-lanes is on; turn that flag on in the environment.",
    );
  });

  it("refuses a row that has no readable asOf, and names that lane", () => {
    const rows = [{ name: "identity", blockers: [] }];
    expect(() =>
      checkLanes({
        snapshotText: snapshotOf(rows),
        names: ["identity"],
        now: NOW,
      }),
    ).toThrow(
      "The lane identity has no readable asOf. Every lane in the cockpit answer must hold asOf, a UTC time.",
    );
  });
});

describe("the lane check: a row it cannot read", () => {
  it("tells the operator to have the cockpit write asOf, for a row that has no readable asOf", () => {
    const rows = [{ name: "identity", blockers: [] }];
    expect(() =>
      checkLanes({
        snapshotText: snapshotOf(rows),
        names: ["identity"],
        now: NOW,
      }),
    ).toThrow(
      "To fix: have the cockpit write asOf for identity, then run the check again.",
    );
  });

  it("refuses a row whose asOf is later than the clock of the check", () => {
    const rows = [
      {
        name: "identity",
        asOf: new Date(NOW.getTime() + MINUTE_MS).toISOString(),
        blockers: [],
      },
    ];
    expect(() =>
      checkLanes({
        snapshotText: snapshotOf(rows),
        names: ["identity"],
        now: NOW,
      }),
    ).toThrow(
      "The lane identity has an asOf later than the clock of the check. Read the clock of the cluster node that runs the check.",
    );
  });

  it("refuses an empty list of names, so a check of no lanes cannot pass", () => {
    expect(() =>
      checkLanes({ snapshotText: snapshotOf([]), names: [], now: NOW }),
    ).toThrow(
      "No lane names were given. Set lanes in the chart values to the six lane names.",
    );
  });

  it("tells the operator to have the cockpit write blockers, for a row that has no readable blockers list", () => {
    const rows = [{ name: "identity", asOf: postedMinutesAgo(5) }];
    expect(() =>
      checkLanes({
        snapshotText: snapshotOf(rows),
        names: ["identity"],
        now: NOW,
      }),
    ).toThrow(
      "To fix: have the cockpit write blockers for identity, an empty list when it has none, then run the check again.",
    );
  });

  it("refuses a row that has no blockers list, and names that lane", () => {
    const rows = [{ name: "identity", asOf: postedMinutesAgo(5) }];
    expect(() =>
      checkLanes({
        snapshotText: snapshotOf(rows),
        names: ["identity"],
        now: NOW,
      }),
    ).toThrow(
      "The lane identity has no readable blockers list. Every lane in the cockpit answer must hold blockers.",
    );
  });
});
