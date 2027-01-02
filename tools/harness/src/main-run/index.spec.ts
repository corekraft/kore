import { describe, expect, it } from "vitest";
import {
  MAIN_GROUP_RUN_FLAG,
  mainGroupRunOn,
  pickGroupRunCommit,
  type WaitingMerge,
} from "./index.js";

describe("the main-run barrel", () => {
  it("picks the newest commit of 20 waiting merges", () => {
    const waiting: WaitingMerge[] = Array.from({ length: 20 }, (_, index) => ({
      sha: `commit-${index + 1}`,
      mergedAt: new Date("2027-01-02T10:00:00Z"),
    }));

    expect(pickGroupRunCommit(waiting, new Date("2027-01-02T10:00:00Z"))).toBe(
      "commit-20",
    );
  });

  it("gives the main-group-run flag name and its reader", () => {
    expect(MAIN_GROUP_RUN_FLAG).toBe("main-group-run");
    expect(typeof mainGroupRunOn).toBe("function");
  });
});
