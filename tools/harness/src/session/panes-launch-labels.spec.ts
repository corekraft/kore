import { describe, expect, it } from "vitest";
import { labelsOf } from "./panes-launch.js";

describe("labelsOf keeps the labels a relaunch needs", () => {
  it("drops the labels hc itself sets, and keeps the session and user labels", () => {
    expect(
      labelsOf({
        "kore-session": "issue-1",
        "herdr.seen": "8",
        "herdr.space": "sp1",
        where: "plan19 / 1",
      }),
    ).toEqual({ "kore-session": "issue-1", where: "plan19 / 1" });
  });
});
