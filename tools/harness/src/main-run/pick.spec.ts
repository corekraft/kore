import { describe, expect, it } from "vitest";
import { pickGroupRunCommit, type WaitingMerge } from "./pick.js";

const FIRST_MERGE = new Date("2027-01-02T10:00:00Z");
const TEN_MINUTES_MS = 10 * 60 * 1000;

function mergesAt(
  count: number,
  mergedAtOf: (index: number) => Date,
): WaitingMerge[] {
  return Array.from({ length: count }, (_, index) => ({
    sha: `commit-${index + 1}`,
    mergedAt: mergedAtOf(index),
  }));
}

function minutesAfter(start: Date, minutes: number): Date {
  return new Date(start.getTime() + minutes * 60 * 1000);
}

describe("the group run picker", () => {
  it("picks the newest commit once 20 merges wait", () => {
    const waiting = mergesAt(20, () => FIRST_MERGE);

    expect(pickGroupRunCommit(waiting, FIRST_MERGE)).toBe("commit-20");
  });

  it("picks nothing while 19 merges wait for less than 10 minutes", () => {
    const waiting = mergesAt(19, () => FIRST_MERGE);
    const nineMinutesLater = new Date(
      FIRST_MERGE.getTime() + TEN_MINUTES_MS - 1,
    );

    expect(pickGroupRunCommit(waiting, nineMinutesLater)).toBeUndefined();
  });

  it("picks the newest commit when the oldest of 19 waiting merges is 10 minutes old", () => {
    const waiting = mergesAt(19, (index) =>
      index === 0 ? FIRST_MERGE : minutesAfter(FIRST_MERGE, 9),
    );

    expect(pickGroupRunCommit(waiting, minutesAfter(FIRST_MERGE, 10))).toBe(
      "commit-19",
    );
  });

  it("picks nothing when no merge waits", () => {
    expect(
      pickGroupRunCommit([], minutesAfter(FIRST_MERGE, 60)),
    ).toBeUndefined();
  });
});
