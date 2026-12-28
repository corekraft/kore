import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LaneCheckError,
  checkLanes,
} from "../../../../infra/charts/signin-test-user/files/lane-rows.mjs";

const fixturePath = fileURLToPath(
  new URL(
    "../../../../apps/undercurrent/schema/fixtures/snapshot-with-lanes.json",
    import.meta.url,
  ),
);
const NOW = new Date("2026-12-21T17:00:00Z");

function fixtureText(): string {
  return readFileSync(fixturePath, "utf8");
}

function fixtureWith(change: (lane: Record<string, unknown>) => void): string {
  const answer = JSON.parse(fixtureText());
  change(answer.lanes[0]);
  return JSON.stringify(answer);
}

describe("the lane check reads a real answer of the Undercurrent contract", () => {
  it("holds, in the contract fixture, the lanes with the name, asOf and blockers that the check reads", () => {
    const answer = JSON.parse(fixtureText());
    expect(answer.lanes.map((lane: { name: string }) => lane.name)).toEqual([
      "agent-runtime",
      "delivery-probe",
    ]);
    for (const lane of answer.lanes) {
      expect(typeof lane.asOf).toBe("string");
      expect(Array.isArray(lane.blockers)).toBe(true);
    }
  });

  it("prints a lane with a blocker as blocked, with its age in minutes, and passes it", () => {
    const { lines, passed } = checkLanes({
      snapshotText: fixtureText(),
      names: ["agent-runtime"],
      now: NOW,
    });
    expect(lines).toEqual(["agent-runtime state=blocked age=15min PASS"]);
    expect(passed).toBe(true);
  });

  it("prints a lane silent for 30 minutes or more with its age, which the fixture's silent lane shows", () => {
    const { lines } = checkLanes({
      snapshotText: fixtureText(),
      names: ["delivery-probe"],
      now: NOW,
    });
    expect(lines).toEqual(["delivery-probe state=silent age=40min PASS"]);
  });

  it("prints both fixture lanes, in the order the names are given", () => {
    const { lines, passed } = checkLanes({
      snapshotText: fixtureText(),
      names: ["delivery-probe", "agent-runtime"],
      now: NOW,
    });
    expect(lines).toEqual([
      "delivery-probe state=silent age=40min PASS",
      "agent-runtime state=blocked age=15min PASS",
    ]);
    expect(passed).toBe(true);
  });

  it("fails a name the contract answer does not hold, and names the fix", () => {
    const { lines, passed } = checkLanes({
      snapshotText: fixtureText(),
      names: ["uc-lane-record"],
      now: NOW,
    });
    expect(lines).toEqual([
      expect.stringMatching(
        /^uc-lane-record state=missing age=unknown FAIL\. To fix: the cockpit answer holds no row for uc-lane-record; make that lane post to the cockpit, then run the check again\.$/,
      ),
    ]);
    expect(passed).toBe(false);
  });
});

describe("the lane check refuses a contract answer it cannot read", () => {
  it("refuses a lane of the contract answer that holds no asOf, and names the lane and the fix", () => {
    const snapshotText = fixtureWith((lane) => {
      delete lane.asOf;
    });
    expect(() =>
      checkLanes({ snapshotText, names: ["agent-runtime"], now: NOW }),
    ).toThrow(LaneCheckError);
    expect(() =>
      checkLanes({ snapshotText, names: ["agent-runtime"], now: NOW }),
    ).toThrow(/The lane agent-runtime has no readable asOf\. .*To fix:/);
  });

  it("refuses a lane of the contract answer that holds no blockers list, and names the lane and the fix", () => {
    const snapshotText = fixtureWith((lane) => {
      delete lane.blockers;
    });
    expect(() =>
      checkLanes({ snapshotText, names: ["agent-runtime"], now: NOW }),
    ).toThrow(
      /The lane agent-runtime has no readable blockers list\. .*To fix:/,
    );
  });
});
