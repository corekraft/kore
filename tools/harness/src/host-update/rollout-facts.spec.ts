import { describe, expect, it, vi, beforeEach } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { commit } from "./accept-rule-support.js";
import { JUDGE_APP } from "./allowlist.js";
import { readCommitFacts } from "./history.js";
import {
  HOSTS_PATH,
  readRolloutVerdict,
  type RolloutRequest,
} from "./rollout-facts.js";
import { CHART_PATHS } from "./rollout-chart-paths.js";
import {
  judgeCommit,
  judgeRollout,
  startsRollout,
  type RolloutVerdict,
} from "./rollout-rule.js";
import type { PathGetter } from "./github-facts.js";

vi.mock("./history.js", () => ({ readCommitFacts: vi.fn() }));
vi.mock("./rollout-rule.js", () => ({
  judgeCommit: vi.fn(),
  judgeRollout: vi.fn(),
  startsRollout: vi.fn(),
}));

const ROOT = "/repo";
const GIT = "git";
const HEAD = "a";
const APPLIED = "b".repeat(40);
const CHANGED_HOST = "infra/hosts/vps/roles/base/tasks/main.yaml";
const CHANGED_CHART = "infra/charts/opa-authorizer/Chart.yaml";

type Answer = Partial<RunResult>;

const request: RolloutRequest = {
  main: "origin/main",
  since: APPLIED,
  release: "v0.59.0",
  hostApplied: APPLIED,
  judge: JUDGE_APP,
};

const verdict: RolloutVerdict = { verdict: "hold", head: HEAD, commits: [] };

const gitDiff = (from: string, paths: readonly string[]): string[] => [
  "diff",
  "--name-only",
  "--no-renames",
  "-z",
  from,
  HEAD,
  "--",
  ...paths,
];

function gitAnswering(answers: Array<[readonly string[], Answer]>) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const hit = answers.find(([given]) => given.join(" ") === args.join(" "));
    if (hit === undefined) {
      throw new Error(`unexpected git call: ${args.join(" ")}`);
    }
    return { stdout: "", stderr: "", code: 0, ...hit[1] };
  });
  return { runner: { run }, run };
}

const source = { get: vi.fn() as PathGetter, repo: "corekraft/kore" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readCommitFacts).mockResolvedValue([commit(HEAD)]);
  vi.mocked(judgeRollout).mockReturnValue(verdict);
});

describe("readRolloutVerdict asks the rollout rule for the verdict", () => {
  it("passes the commits, the judge, and the host and chart changes split from git to the rule", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), { stdout: `${CHANGED_HOST}\0` }],
      [
        gitDiff("refs/tags/v0.59.0", CHART_PATHS),
        { stdout: `${CHANGED_CHART}\0` },
      ],
    ]);
    await readRolloutVerdict(runner, ROOT, request);
    expect(judgeRollout).toHaveBeenCalledWith({
      commits: [commit(HEAD)],
      judge: JUDGE_APP,
      hostChanges: [CHANGED_HOST],
      chartChanges: [CHANGED_CHART],
    });
  });

  it("returns the verdict the rule gives, unchanged", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await expect(readRolloutVerdict(runner, ROOT, request)).resolves.toBe(
      verdict,
    );
  });

  it("compares the host and the release tag with the head, in the root", async () => {
    const { runner, run } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, request);
    expect(run.mock.calls).toEqual([
      [GIT, gitDiff(APPLIED, [HOSTS_PATH]), { cwd: ROOT }],
      [GIT, gitDiff("refs/tags/v0.59.0", CHART_PATHS), { cwd: ROOT }],
    ]);
  });

  it("reads the commits through the history module, with the given source, the rollout's starts-rollout test, and no read cap", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, request, source);
    expect(readCommitFacts).toHaveBeenCalledWith(
      runner,
      ROOT,
      {
        main: "origin/main",
        since: APPLIED,
        cap: undefined,
        held: expect.any(Function),
      },
      source,
      startsRollout,
    );
  });
});

describe("readRolloutVerdict with a read cap", () => {
  it("passes the cap to the history read", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, { ...request, readCap: 2 }, source);
    expect(readCommitFacts).toHaveBeenCalledWith(
      runner,
      ROOT,
      {
        main: "origin/main",
        since: APPLIED,
        cap: 2,
        held: expect.any(Function),
      },
      source,
      startsRollout,
    );
  });
});

describe("readRolloutVerdict holds a commit the rule holds on its own", () => {
  it("gives the history read a held test that asks the rule about the commit alone, with the judge", async () => {
    vi.mocked(judgeCommit).mockReturnValue({
      sha: HEAD,
      verdict: "hold",
      reasons: ["a file we could not read"],
    });
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, request);
    const options = vi.mocked(readCommitFacts).mock.calls[0]?.[2];
    expect(options?.held?.(commit(HEAD))).toBe(true);
    expect(judgeCommit).toHaveBeenCalledWith(commit(HEAD), JUDGE_APP);
  });
});

describe("readRolloutVerdict with no commit", () => {
  it("passes no changes to the rule and runs no git diff", async () => {
    vi.mocked(readCommitFacts).mockResolvedValue([]);
    const { runner, run } = gitAnswering([]);
    await readRolloutVerdict(runner, ROOT, request);
    expect(judgeRollout).toHaveBeenCalledWith({
      commits: [],
      judge: JUDGE_APP,
      hostChanges: [],
      chartChanges: [],
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("returns the verdict the rule gives for no commit", async () => {
    vi.mocked(readCommitFacts).mockResolvedValue([]);
    const { runner } = gitAnswering([]);
    await expect(readRolloutVerdict(runner, ROOT, request)).resolves.toBe(
      verdict,
    );
  });
});

describe("readRolloutVerdict refuses a bad request", () => {
  it("refuses a release tag that is not vX.Y.Z, and reads nothing", async () => {
    const { runner, run } = gitAnswering([]);
    await expect(
      readRolloutVerdict(runner, ROOT, { ...request, release: "0.59" }),
    ).rejects.toThrow(
      "the release tag 0.59 is not vX.Y.Z. Pass the tag of the newest release.",
    );
    expect(readCommitFacts).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a host applied commit that is not a full commit id, and reads nothing", async () => {
    const { runner, run } = gitAnswering([]);
    await expect(
      readRolloutVerdict(runner, ROOT, { ...request, hostApplied: "abc123" }),
    ).rejects.toThrow(
      "the host applied commit abc123 is not a full commit id of 40 characters. Pass the text of /etc/kore-host-update/applied.",
    );
    expect(readCommitFacts).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it.each([0, 1.5])(
    "refuses a read cap of %s, which is not a whole number above zero, and reads nothing",
    async (readCap) => {
      const { runner, run } = gitAnswering([]);
      await expect(
        readRolloutVerdict(runner, ROOT, { ...request, readCap }),
      ).rejects.toThrow(
        `the read cap ${readCap} is not a whole number above zero. Pass the most commits to read from GitHub, or leave it out to read them all.`,
      );
      expect(readCommitFacts).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    },
  );
});

describe("readRolloutVerdict refuses a failed git compare", () => {
  it("refuses a verdict when git cannot compare the host applied commit with the head", async () => {
    const { runner } = gitAnswering([
      [
        gitDiff(APPLIED, [HOSTS_PATH]),
        { code: 128, stderr: "fatal: bad object\n" },
      ],
    ]);
    await expect(readRolloutVerdict(runner, ROOT, request)).rejects.toThrow(
      `could not compare ${APPLIED} with ${HEAD}: fatal: bad object. Fetch origin with its tags, then rerun.`,
    );
    expect(judgeRollout).not.toHaveBeenCalled();
  });

  it("refuses a verdict when git cannot compare the release tag with the head", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [
        gitDiff("refs/tags/v0.59.0", CHART_PATHS),
        { code: 128, stderr: "fatal: ambiguous argument\n" },
      ],
    ]);
    await expect(readRolloutVerdict(runner, ROOT, request)).rejects.toThrow(
      `could not compare refs/tags/v0.59.0 with ${HEAD}: fatal: ambiguous argument. Fetch origin with its tags, then rerun.`,
    );
    expect(judgeRollout).not.toHaveBeenCalled();
  });
});
