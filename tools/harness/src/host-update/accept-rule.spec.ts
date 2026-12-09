import { describe, expect, it } from "vitest";
import { JUDGE_APP } from "./allowlist.js";
import { judgeRange, type CommitFact, type RuleInput } from "./accept-rule.js";

const GREEN = { check: "success", full: "success" };
const REQUIRED = ["check", "full"];
const BASE_TASK = "infra/hosts/vps/roles/base/tasks/main.yaml";
const NEOVIM_TASK = "infra/hosts/vps/roles/neovim/tasks/main.yaml";
const K3S_TASK = "infra/hosts/vps/roles/k3s/tasks/main.yaml";
const SITE = "infra/hosts/vps/site.yaml";
const OVERLAY = "infra/environments/vps/environment.yaml";
const WORKFLOW = ".github/workflows/ci.yaml";
const UPDATER = "tools/harness/src/host-update/accept-rule.ts";

function commit(sha: string, overrides: Partial<CommitFact> = {}): CommitFact {
  return {
    sha,
    parents: ["parent"],
    paths: [],
    links: [],
    unread: [],
    pullRequests: [{ base: "main", mergeCommitSha: sha, mergedBy: JUDGE_APP }],
    checks: { ...GREEN },
    ...overrides,
  };
}

function input(
  commits: CommitFact[],
  overrides: Partial<RuleInput> = {},
): RuleInput {
  return {
    commits,
    requiredChecks: REQUIRED,
    judge: JUDGE_APP,
    ...overrides,
  };
}

function reasonsOf(commits: CommitFact[]): string {
  return (judgeRange(input(commits)).held[0]?.reasons ?? []).join(" | ");
}

describe("judgeRange, when no host input changes", () => {
  it("accepts a range that changes no host input, and holds nothing in it", () => {
    const verdict = judgeRange(
      input([
        commit("a", { paths: ["docs/index.md"], pullRequests: [] }),
        commit("b", { paths: ["tools/kore/src/x.ts"], pullRequests: [] }),
      ]),
    );
    expect(verdict.accepted).toBe(true);
    expect(verdict.head).toBe("b");
    expect(verdict.held).toStrictEqual([]);
    expect(verdict.commits.every((c) => !c.hostInput)).toBe(true);
  });

  it("accepts an empty range with no head to apply", () => {
    const verdict = judgeRange(input([]));
    expect(verdict.accepted).toBe(true);
    expect(verdict.head).toBeUndefined();
  });

  it("holds nothing for a commit that changes no host input, even one pushed directly", () => {
    const verdict = judgeRange(
      input([
        commit("a", { paths: ["README.md"], pullRequests: [], checks: {} }),
      ]),
    );
    expect(verdict.accepted).toBe(true);
    expect(verdict.held).toStrictEqual([]);
  });

  it("does not hold a check workflow change that touches no host input", () => {
    const verdict = judgeRange(input([commit("a", { paths: [WORKFLOW] })]));
    expect(verdict.accepted).toBe(true);
    expect(verdict.commits[0]?.hostInput).toBe(false);
  });
});

describe("judgeRange, provenance of a host input commit", () => {
  it("accepts a host input commit that a judge-merged pull request merged into main, with the required checks green", () => {
    const verdict = judgeRange(input([commit("a", { paths: [BASE_TASK] })]));
    expect(verdict.accepted).toBe(true);
    expect(verdict.commits[0]).toMatchObject({
      sha: "a",
      hostInput: true,
      held: false,
      reasons: [],
    });
  });

  it("accepts a judge-merged revert of a host change, since a revert is not a restore", () => {
    const verdict = judgeRange(
      input([commit("revert", { paths: [NEOVIM_TASK] })]),
    );
    expect(verdict.accepted).toBe(true);
    expect(verdict.head).toBe("revert");
  });

  it("holds a host input commit that was pushed directly, with no pull request into main", () => {
    const verdict = judgeRange(
      input([commit("a", { paths: [BASE_TASK], pullRequests: [] })]),
    );
    expect(verdict.accepted).toBe(false);
    expect(verdict.held.map((c) => c.sha)).toEqual(["a"]);
    expect(
      reasonsOf([commit("a", { paths: [BASE_TASK], pullRequests: [] })]),
    ).toContain("direct push");
  });

  it("holds a host input commit whose pull request merged into a branch other than main", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      pullRequests: [
        { base: "release", mergeCommitSha: "a", mergedBy: JUDGE_APP },
      ],
    });
    expect(reasonsOf([sha])).toContain("direct push");
  });

  it("holds a host input commit that is not the merge commit of its pull request", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      pullRequests: [
        { base: "main", mergeCommitSha: "other", mergedBy: JUDGE_APP },
      ],
    });
    expect(reasonsOf([sha])).toContain("direct push");
  });

  it("holds a host input commit that another account merged, not the judge", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      pullRequests: [
        { base: "main", mergeCommitSha: "a", mergedBy: "someone" },
      ],
    });
    expect(reasonsOf([sha])).toContain("merged by someone, not the judge");
  });
});

describe("judgeRange, required checks of a host input commit", () => {
  it("holds a host input commit when a required check is not green", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      checks: { check: "failure", full: "success" },
    });
    expect(reasonsOf([sha])).toContain(
      "required check check is failure, not success",
    );
  });

  it("holds a host input commit when a required check has no run on the commit", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      checks: { check: "success" },
    });
    expect(reasonsOf([sha])).toContain("no run of required check full");
  });

  it("reads the required check names from the input, so a check the commit reports cannot stand in for one it lacks", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      checks: { check: "success", renamed: "success" },
    });
    expect(reasonsOf([sha])).toContain("no run of required check full");
  });

  it("holds a commit that changes a check workflow and a host input together", () => {
    const sha = commit("a", { paths: [BASE_TASK, WORKFLOW] });
    expect(reasonsOf([sha])).toContain(
      "changes a check workflow and a host input together",
    );
  });
});

describe("judgeRange, the paths a root apply may change", () => {
  it("holds a host input commit that changes a role the root apply does not allow", () => {
    const sha = commit("a", { paths: [K3S_TASK] });
    expect(reasonsOf([sha])).toContain(
      `changes ${K3S_TASK}, which the root apply does not allow`,
    );
  });

  it("holds a host input commit that changes the site playbook", () => {
    expect(reasonsOf([commit("a", { paths: [SITE] })])).toContain(
      "does not allow",
    );
  });

  it("holds a host input commit that changes the vps overlay", () => {
    expect(reasonsOf([commit("a", { paths: [OVERLAY] })])).toContain(
      "does not allow",
    );
  });

  it("holds a commit that changes the updater itself", () => {
    expect(reasonsOf([commit("a", { paths: [UPDATER] })])).toContain(
      "changes the updater itself",
    );
  });
});

describe("judgeRange, a commit it cannot judge in full", () => {
  it("holds a merge commit with more than one parent that changes a host input", () => {
    const sha = commit("a", { paths: [BASE_TASK], parents: ["p", "side"] });
    expect(reasonsOf([sha])).toContain("is a merge commit with 2 parents");
  });

  it("holds a host input commit that writes a symlink or submodule in a host input", () => {
    const sha = commit("a", { paths: [BASE_TASK], links: [BASE_TASK] });
    expect(reasonsOf([sha])).toContain(
      `writes a symlink or submodule at ${BASE_TASK}`,
    );
  });

  it("does not hold for a symlink outside the host inputs", () => {
    const verdict = judgeRange(
      input([
        commit("a", {
          paths: [BASE_TASK, "docs/link"],
          links: ["docs/link"],
        }),
      ]),
    );
    expect(verdict.accepted).toBe(true);
  });

  it("holds a host input commit for each read that came back partial", () => {
    const sha = commit("a", {
      paths: [BASE_TASK],
      unread: ["GitHub lists 100 of 101 check runs"],
    });
    expect(reasonsOf([sha])).toContain("GitHub lists 100 of 101 check runs");
  });

  it.each([
    ["another account", "someone"],
    ["nobody", undefined],
  ])(
    "holds when a second pull request that claims the commit was merged by %s",
    (_who, mergedBy) => {
      const sha = commit("a", {
        paths: [BASE_TASK],
        pullRequests: [
          { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
          { base: "main", mergeCommitSha: "a", mergedBy },
        ],
      });
      expect(reasonsOf([sha])).toContain("not the judge");
    },
  );

  it("holds a host input commit when no required check is named", () => {
    const verdict = judgeRange(
      input([commit("a", { paths: [BASE_TASK] })], { requiredChecks: [] }),
    );
    expect(verdict.accepted).toBe(false);
    expect(verdict.held[0]?.reasons.join()).toContain(
      "no required check is named",
    );
  });
});

describe("judgeRange, what else counts as a host input or the updater", () => {
  it("holds a change to the local overlay that the playbook reads", () => {
    const path = "infra/environments/local/environment.yaml";
    expect(reasonsOf([commit("a", { paths: [path] })])).toContain(
      `changes ${path}, which the root apply does not allow`,
    );
  });

  it.each([
    "tools/harness/src/cli/host-commands.ts",
    "tools/harness/src/cli/host.ts",
  ])("holds a change to %s, a part of the updater", (path) => {
    expect(reasonsOf([commit("a", { paths: [path] })])).toContain(
      `changes the updater itself: ${path}`,
    );
  });
});

describe("judgeRange, the range as a whole", () => {
  it("holds the whole range when one commit is held, and names only the held commit", () => {
    const verdict = judgeRange(
      input([
        commit("good", { paths: [BASE_TASK] }),
        commit("bad", { paths: [NEOVIM_TASK], pullRequests: [] }),
        commit("later", { paths: [NEOVIM_TASK] }),
      ]),
    );
    expect(verdict.accepted).toBe(false);
    expect(verdict.held.map((c) => c.sha)).toEqual(["bad"]);
    expect(verdict.head).toBe("later");
    expect(verdict.commits.map((c) => [c.sha, c.held])).toEqual([
      ["good", false],
      ["bad", true],
      ["later", false],
    ]);
  });

  it("names every reason a held commit fails, not only the first", () => {
    const reasons = reasonsOf([
      commit("a", {
        paths: [K3S_TASK],
        pullRequests: [],
        checks: { check: "failure" },
      }),
    ]);
    expect(reasons).toContain("direct push");
    expect(reasons).toContain("required check check is failure");
    expect(reasons).toContain("does not allow");
  });
});
