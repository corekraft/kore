import { describe, expect, it } from "vitest";
import {
  fixOf,
  groupRedCommitsOf,
  redRunsOf,
  refusalOf,
  repairsOf,
  type GroupRun,
  type PushRun,
} from "./main-red.js";

const REPO = "corekraft/kore";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/7";

function pushRun(overrides: Partial<PushRun> = {}): PushRun {
  return {
    id: 7,
    status: "completed",
    conclusion: "success",
    headSha: "abcdef1234567890",
    url: RUN_URL,
    attempt: 1,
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

  it("reads a first attempt that is still running as no red state", () => {
    const firstAttempt = pushRun({ status: "in_progress", conclusion: null });
    expect(redRunsOf([firstAttempt])).toEqual([]);
  });

  it("reads a rerun that is still running as red", () => {
    const rerun = pushRun({
      status: "in_progress",
      conclusion: null,
      attempt: 2,
    });
    expect(redRunsOf([rerun])).toEqual([{ run: rerun, reason: "running" }]);
  });

  it("reads a run whose attempt number is unknown, while it runs, as red", () => {
    const unknown = pushRun({
      status: "queued",
      conclusion: null,
      attempt: Number.NaN,
    });
    expect(redRunsOf([unknown])).toEqual([{ run: unknown, reason: "running" }]);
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
      `main is red. The check run 7 of commit abcdef1 on main failed: ${RUN_URL}. PR #42 was not merged. Fix it: rerun run 7 with \`gh run rerun 7 --repo corekraft/kore\`; or open a pull request whose body has the line \`Repairs: 7\` and whose full run passes on its head; or while main stays red, have a person dispatch \`gh workflow run full.yml --ref main\` and let it pass. Then rerun \`harness judge merge 42\`. Check the red state with \`harness main-red status\`.`,
    );
  });

  it("names the dispatch of a full run on main as a fix for a failed run", () => {
    const failed = [
      { run: pushRun({ conclusion: "failure" }), reason: "failed" as const },
    ];
    expect(refusalOf(failed, 42, REPO, "harness judge merge 42")).toContain(
      "gh workflow run full.yml --ref main",
    );
  });

  it("names a wait for a running run, and no dispatch, when only a run still runs", () => {
    const running = [
      {
        run: pushRun({ status: "in_progress", conclusion: null, attempt: 2 }),
        reason: "running" as const,
      },
    ];
    const refusal = refusalOf(running, 42, REPO, "harness judge merge 42");
    expect(refusal).toContain("wait for run 7 to finish");
    expect(refusal).not.toContain("gh workflow run full.yml");
  });
});

describe("groupRedCommitsOf", () => {
  const COMMITS = ["a1a1a1a", "b2b2b2b", "c3c3c3c"];

  function group(overrides: Partial<PushRun> = {}): GroupRun {
    return {
      run: pushRun({ headSha: "c3c3c3c", ...overrides }),
      commits: COMMITS,
    };
  }

  it("makes each commit of a failed group run red, each named with the group run", () => {
    const failed = group({ conclusion: "failure" });
    expect(groupRedCommitsOf([failed], true)).toEqual(
      COMMITS.map((commit) => ({
        commit,
        run: failed.run,
        reason: "failed",
      })),
    );
  });

  it("makes no commit red when the group run passed", () => {
    expect(groupRedCommitsOf([group()], true)).toEqual([]);
  });

  it("makes no commit red when the flag is off, even for a failed group run", () => {
    expect(
      groupRedCommitsOf([group({ conclusion: "failure" })], false),
    ).toEqual([]);
  });

  it("keeps the head of a failed group run red when it lists no other commit", () => {
    const failed = { ...group({ conclusion: "failure" }), commits: [] };
    expect(groupRedCommitsOf([failed], true)).toEqual([
      { commit: "c3c3c3c", run: failed.run, reason: "failed" },
    ]);
  });

  it("makes each commit red while a rerun of the group run still runs", () => {
    const rerun = group({
      status: "in_progress",
      conclusion: null,
      attempt: 2,
    });
    expect(groupRedCommitsOf([rerun], true)).toEqual(
      COMMITS.map((commit) => ({
        commit,
        run: rerun.run,
        reason: "running",
      })),
    );
  });
});

describe("fixOf", () => {
  it("lists the fixes of a red run without the refusal around them", () => {
    expect(
      fixOf(
        [{ run: pushRun({ conclusion: "failure" }), reason: "failed" }],
        REPO,
      ),
    ).toBe(
      "rerun run 7 with `gh run rerun 7 --repo corekraft/kore`; or open a pull request whose body has the line `Repairs: 7` and whose full run passes on its head; or while main stays red, have a person dispatch `gh workflow run full.yml --ref main` and let it pass",
    );
  });
});
