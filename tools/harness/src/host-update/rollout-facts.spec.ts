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
import { startsRollout } from "./rollout-rule.js";
import type { PathGetter } from "./github-facts.js";

vi.mock("./history.js", () => ({ readCommitFacts: vi.fn() }));

const ROOT = "/repo";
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
});

describe("readRolloutVerdict judges the rollout", () => {
  it("holds a rollout while a chart file differs from the release tag, and a newer release with no chart change accepts it", async () => {
    const held = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [
        gitDiff("refs/tags/v0.59.0", CHART_PATHS),
        { stdout: `${CHANGED_CHART}\0` },
      ],
    ]);
    await expect(
      readRolloutVerdict(held.runner, ROOT, request),
    ).resolves.toMatchObject({ verdict: "hold" });

    const cleared = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.60.0", CHART_PATHS), {}],
    ]);
    await expect(
      readRolloutVerdict(cleared.runner, ROOT, {
        ...request,
        release: "v0.60.0",
      }),
    ).resolves.toMatchObject({ verdict: "accept" });
  });

  it("holds a rollout while the host has not applied a change that the rollout brings", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), { stdout: `${CHANGED_HOST}\0` }],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await expect(
      readRolloutVerdict(runner, ROOT, request),
    ).resolves.toMatchObject({ verdict: "hold" });
  });

  it("compares the host and the release tag with the head, in the root", async () => {
    const { runner, run } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, request);
    expect(run).toHaveBeenCalledWith("git", gitDiff(APPLIED, [HOSTS_PATH]), {
      cwd: ROOT,
    });
    expect(run).toHaveBeenCalledWith(
      "git",
      gitDiff("refs/tags/v0.59.0", CHART_PATHS),
      { cwd: ROOT },
    );
  });

  it("reads the commits through the history module, with the given source and the rollout's starts-rollout test", async () => {
    const { runner } = gitAnswering([
      [gitDiff(APPLIED, [HOSTS_PATH]), {}],
      [gitDiff("refs/tags/v0.59.0", CHART_PATHS), {}],
    ]);
    await readRolloutVerdict(runner, ROOT, request, source);
    expect(readCommitFacts).toHaveBeenCalledWith(
      runner,
      ROOT,
      { main: "origin/main", since: APPLIED },
      source,
      startsRollout,
    );
  });
});

describe("readRolloutVerdict with no commit", () => {
  it("skips a rollout with no commit, and runs no git diff", async () => {
    vi.mocked(readCommitFacts).mockResolvedValue([]);
    const { runner, run } = gitAnswering([]);
    await expect(
      readRolloutVerdict(runner, ROOT, request),
    ).resolves.toStrictEqual({ verdict: "skip", head: undefined, commits: [] });
    expect(run).not.toHaveBeenCalled();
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
  });
});
