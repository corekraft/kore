import { describe, expect, it } from "vitest";
import { redRunsOf, refusalOf, repairsOf, type PushRun } from "./main-red.js";

const REPO = "corekraft/kore";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/7";

function pushRun(overrides: Partial<PushRun> = {}): PushRun {
  return {
    id: 7,
    status: "completed",
    conclusion: "success",
    headSha: "abcdef1234567890",
    url: RUN_URL,
    ...overrides,
  };
}

describe("redRunsOf", () => {
  it("reads a successful push run as no red state", () => {
    expect(redRunsOf([pushRun()])).toEqual([]);
  });

  it("reads a failed push run as red and names it failed", () => {
    const failed = pushRun({ conclusion: "failure" });
    expect(redRunsOf([failed])).toEqual([{ run: failed, reason: "failed" }]);
  });

  it("reads a push run that is still running as red", () => {
    const running = pushRun({ status: "in_progress", conclusion: null });
    expect(redRunsOf([running])).toEqual([{ run: running, reason: "running" }]);
  });

  it("reads a conclusion this read does not know as red", () => {
    const neutral = pushRun({ conclusion: "neutral" });
    expect(redRunsOf([neutral])).toEqual([{ run: neutral, reason: "unknown" }]);
  });
});

describe("repairsOf", () => {
  it("reads each Repairs line as the run id it names", () => {
    expect(repairsOf("Fixes the gate.\nRepairs: 48983573863\n")).toEqual([
      48983573863,
    ]);
  });

  it("ignores a line that does not read as a Repairs line with a run id", () => {
    expect(
      repairsOf("Repairs: the failed run\nrepairs: 12\nSee Repairs: 12"),
    ).toEqual([]);
  });
});

describe("refusalOf", () => {
  it("names the failed commit, the run, its link and the fixes", () => {
    expect(
      refusalOf(
        [{ run: pushRun({ conclusion: "failure" }), reason: "failed" }],
        42,
        REPO,
        "harness judge merge 42",
      ),
    ).toBe(
      `main is red. The check run 7 of commit abcdef1 on main failed: ${RUN_URL}. PR #42 was not merged. Fix it: rerun run 7 with \`gh run rerun 7 --repo corekraft/kore\`, or open a pull request whose body has the line \`Repairs: 7\` and whose full run passes on its head. Then rerun \`harness judge merge 42\`. Check the red state with \`harness main-red status\`.`,
    );
  });
});
