import { beforeEach, describe, expect, it, vi } from "vitest";
import { provenanceReasons, runReasons } from "./accept-rule.js";
import { BASE_FILE, CHECK, commit } from "./accept-rule-support.js";
import { JUDGE_APP } from "./allowlist.js";
import {
  VERSIONS_PATH,
  judgeRollout,
  startsRollout,
  type RolloutInput,
} from "./rollout-rule.js";

vi.mock("./accept-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./accept-rule.js")>()),
  provenanceReasons: vi.fn(),
  runReasons: vi.fn(),
}));

const input = (overrides: Partial<RolloutInput> = {}): RolloutInput => ({
  commits: [],
  judge: JUDGE_APP,
  hostChanges: [],
  chartChanges: [],
  ...overrides,
});

const INERT = "docs/index.md";

beforeEach(() => {
  vi.mocked(provenanceReasons).mockReturnValue([]);
  vi.mocked(runReasons).mockReturnValue([]);
});

describe("startsRollout", () => {
  it.each([
    [["docs/index.md", "docs/plans/a.md"], false],
    [["docs/index.md", BASE_FILE], true],
    [["docs/decisions/a.md"], true],
    [["docs/domains/a/decisions/b.md"], true],
  ])("is %s for the paths %j", (paths, starts) => {
    expect(startsRollout({ parents: ["p"], paths, links: [] })).toBe(starts);
  });
});

describe("judgeRollout, a commit that starts a rollout", () => {
  it("accepts a good commit and gives the range the same verdict", () => {
    const verdict = judgeRollout(input({ commits: [commit("a")] }));
    expect(verdict.verdict).toBe("accept");
    expect(verdict.head).toBe("a");
    expect(verdict.commits).toStrictEqual([
      { sha: "a", verdict: "accept", reasons: [] },
    ]);
  });

  it("holds a commit that provenance refuses, and asks it about the judge", () => {
    vi.mocked(provenanceReasons).mockReturnValue([
      "merged by someone, not the judge kore-judge[bot]",
    ]);
    const one = commit("a");
    const verdict = judgeRollout(input({ commits: [one] }));
    expect(provenanceReasons).toHaveBeenCalledWith(one, JUDGE_APP);
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      "merged by someone, not the judge kore-judge[bot]",
    ]);
  });

  it.each([
    "check run check from .github/workflows/check.yml of app github-actions is failure, not success",
    "has no run of job check of .github/workflows/check.yml from the GitHub Actions app, for a push to main, on the commit",
  ])("holds a commit whose check runs fail or are missing: %s", (reason) => {
    vi.mocked(runReasons).mockReturnValue([reason]);
    const verdict = judgeRollout(input({ commits: [commit("a")] }));
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([reason]);
  });

  it("holds a commit with an unread entry", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a", { unread: ["a file we could not read"] })],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      "a file we could not read",
    ]);
  });

  it("puts the reasons in order: unread, provenance, runs, then the paths", () => {
    vi.mocked(provenanceReasons).mockReturnValue(["p"]);
    vi.mocked(runReasons).mockReturnValue(["r"]);
    const verdict = judgeRollout(
      input({
        commits: [commit("a", { unread: ["u"], paths: [VERSIONS_PATH] })],
      }),
    );
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      "u",
      "p",
      "r",
      "changes the version pins in infra/catalog/versions.yaml",
    ]);
  });
});

describe("judgeRollout, the paths of a rollout commit", () => {
  it("holds a change of the check workflow together with the cluster input", () => {
    const verdict = judgeRollout(
      input({ commits: [commit("a", { paths: [CHECK, BASE_FILE] })] }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      `changes the check workflow file ${CHECK} and the cluster input ${BASE_FILE} together`,
    ]);
  });

  it("names the first path of each kind in the check workflow reason", () => {
    const verdict = judgeRollout(
      input({
        commits: [
          commit("a", {
            paths: [
              CHECK,
              ".github/workflows/nightly.yml",
              BASE_FILE,
              "infra/x.yaml",
            ],
          }),
        ],
      }),
    );
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      `changes the check workflow file ${CHECK} and the cluster input ${BASE_FILE} together`,
    ]);
  });

  it("accepts a change of only check workflow files, since no cluster input moves", () => {
    const verdict = judgeRollout(
      input({
        commits: [
          commit("a", {
            paths: [CHECK, ".github/workflows/nightly.yml"],
          }),
        ],
      }),
    );
    expect(verdict.verdict).toBe("accept");
  });

  it("holds a change of the version pins", () => {
    const verdict = judgeRollout(
      input({ commits: [commit("a", { paths: [VERSIONS_PATH] })] }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      "changes the version pins in infra/catalog/versions.yaml",
    ]);
  });
});

describe("judgeRollout, an inert commit", () => {
  it("skips an inert commit with no pull request and no run, and does not vet it", () => {
    const verdict = judgeRollout(
      input({
        commits: [
          commit("a", {
            paths: ["docs/plans/a.md"],
            pullRequests: [],
            runs: [],
          }),
        ],
      }),
    );
    expect(verdict.verdict).toBe("skip");
    expect(verdict.head).toBe("a");
    expect(verdict.commits).toStrictEqual([
      { sha: "a", verdict: "skip", reasons: [] },
    ]);
    expect(provenanceReasons).not.toHaveBeenCalled();
    expect(runReasons).not.toHaveBeenCalled();
  });
});

describe("judgeRollout, the head", () => {
  it("holds the head for a host change the host does not have yet", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a")],
        hostChanges: ["infra/hosts/vps/roles/base/files/sysctl.conf"],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.head).toBe("a");
    expect(verdict.commits[0]).toStrictEqual({
      sha: "a",
      verdict: "hold",
      reasons: [
        "the host does not have these changes yet: infra/hosts/vps/roles/base/files/sysctl.conf",
      ],
    });
  });

  it("holds the head for a chart change, and says a newer release clears it", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a")],
        chartChanges: [
          "infra/charts/kore/values.yaml",
          "infra/charts/kore/Chart.yaml",
        ],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits[0]?.reasons).toStrictEqual([
      "these chart files differ from the release tag: infra/charts/kore/values.yaml, infra/charts/kore/Chart.yaml. A newer release clears this hold",
    ]);
  });

  it("accepts the same commit with no chart change", () => {
    const verdict = judgeRollout(input({ commits: [commit("a")] }));
    expect(verdict.verdict).toBe("accept");
  });
});

describe("judgeRollout, the head after an inert commit", () => {
  it("holds a head that was skip after a rollout commit, when a chart changes", () => {
    const verdict = judgeRollout(
      input({
        commits: [
          commit("a"),
          commit("b", { paths: [INERT], pullRequests: [], runs: [] }),
        ],
        chartChanges: ["infra/charts/kore/Chart.yaml"],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.head).toBe("b");
    expect(verdict.commits).toStrictEqual([
      { sha: "a", verdict: "accept", reasons: [] },
      {
        sha: "b",
        verdict: "hold",
        reasons: [
          "these chart files differ from the release tag: infra/charts/kore/Chart.yaml. A newer release clears this hold",
        ],
      },
    ]);
  });
});

describe("judgeRollout, a range with no rollout commit", () => {
  it("keeps a range of only skip commits at skip, with a chart change or a host change", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a", { paths: [INERT], pullRequests: [], runs: [] })],
        chartChanges: ["infra/charts/kore/Chart.yaml"],
        hostChanges: ["infra/hosts/vps/roles/base/files/sysctl.conf"],
      }),
    );
    expect(verdict.verdict).toBe("skip");
    expect(verdict.commits).toStrictEqual([
      { sha: "a", verdict: "skip", reasons: [] },
    ]);
  });

  it("gives skip with no head when there is no commit", () => {
    const verdict = judgeRollout(
      input({ chartChanges: ["infra/charts/kore/Chart.yaml"] }),
    );
    expect(verdict).toStrictEqual({
      verdict: "skip",
      head: undefined,
      commits: [],
      safeThrough: undefined,
    });
  });
});
