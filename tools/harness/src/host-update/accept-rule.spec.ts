import { describe, expect, it } from "vitest";
import { needsGitHubFacts } from "./accept-rule.js";
import {
  BASE_FILE,
  BASE_TASK,
  CHECK,
  NEOVIM_TEMPLATE,
  RELEASE,
  ROLES,
  commit,
  judge,
  reasonsOf,
} from "./accept-rule-support.js";

const onNeitherList = (path: string) => `changes ${path}, which is on neither`;

describe("judgeRange, the apply paths", () => {
  it.each([
    BASE_FILE,
    `${ROLES}/base/templates/motd.j2`,
    `${ROLES}/neovim/files/init.lua`,
    NEOVIM_TEMPLATE,
  ])("accepts a judged and green change of %s", (path) => {
    const verdict = judge([commit("a", { paths: [path] })]);
    expect(verdict.accepted).toBe(true);
    expect(verdict.commits[0]).toStrictEqual({
      sha: "a",
      apply: true,
      held: false,
      reasons: [],
    });
  });

  it("accepts a judge-merged revert of an apply path, since a revert is not a restore", () => {
    const verdict = judge([commit("revert", { paths: [NEOVIM_TEMPLATE] })]);
    expect(verdict.accepted).toBe(true);
    expect(verdict.head).toBe("revert");
  });
});

describe("judgeRange, the inert paths", () => {
  it.each([
    "docs/index.md",
    "docs/ideas/0001-a.md",
    "docs/operations/registry.md",
  ])("accepts a change of %s with no pull request and no check run", (path) => {
    const verdict = judge([
      commit("a", { paths: [path], pullRequests: [], runs: [] }),
    ]);
    expect(verdict.accepted).toBe(true);
    expect(verdict.commits[0]?.apply).toBe(false);
  });

  it.each([
    "docs/decisions/classification.yaml",
    "docs/decisions/0001-a.md",
    "docs/domains/host-node/decisions/0142-a.md",
    "docs/domains/ranking.yaml",
  ])(
    "holds a change of %s, which a required check takes a setting from",
    (path) => {
      expect(reasonsOf(commit("a", { paths: [path] }))).toContain(
        onNeitherList(path),
      );
    },
  );
});

describe("judgeRange, any other path", () => {
  it.each([
    ["a check workflow, emptied", CHECK],
    ["a check workflow, hollowed", RELEASE],
    ["a check task", ".mise.toml"],
    ["a role dependency", `${ROLES}/base/meta/main.yaml`],
    ["a role include in a task", BASE_TASK],
    ["a handler", `${ROLES}/base/handlers/main.yaml`],
    ["role defaults", `${ROLES}/neovim/defaults/main.yaml`],
    ["role vars", `${ROLES}/base/vars/main.yaml`],
    ["a role module", `${ROLES}/base/library/x.py`],
    ["another role's files", `${ROLES}/k3s/files/x`],
    ["a role named like an allowed one", `${ROLES}/base-extra/files/x`],
    ["a file in place of the files folder", `${ROLES}/base/files`],
    ["the site playbook", "infra/hosts/vps/site.yaml"],
    ["a playbook input", "infra/environments/vps/environment.yaml"],
    ["the local overlay", "infra/environments/local/environment.yaml"],
    ["the updater", "tools/harness/src/host-update/accept-rule.ts"],
    ["an import of the updater", "tools/harness/src/runtime/runner.ts"],
    ["a root file", "README.md"],
    ["a file named docs", "docs"],
  ])(
    "holds a change of %s, whoever merged it and whatever the checks say",
    (_what, path) => {
      for (const paths of [[path], [BASE_FILE, path]]) {
        const judged = commit("a", { paths });
        expect(reasonsOf(judged)).toContain(onNeitherList(path));
        expect(judge([judged]).accepted).toBe(false);
      }
      expect(
        reasonsOf(commit("a", { paths: [path], pullRequests: [], runs: [] })),
      ).toContain(onNeitherList(path));
    },
  );

  it("gives only the reasons it can know without GitHub for a commit its paths already hold", () => {
    const judged = commit("a", {
      paths: [BASE_FILE, ".mise.toml"],
      pullRequests: [],
      runs: [],
    });
    expect(judge([judged]).held[0]?.reasons).toHaveLength(1);
  });
});

describe("judgeRange, a shape it does not accept anywhere", () => {
  it.each([BASE_FILE, "docs/index.md"])(
    "holds a commit with two parents that changes %s",
    (path) => {
      const judged = commit("a", { paths: [path], parents: ["p", "side"] });
      expect(reasonsOf(judged)).toContain("is a merge commit with 2 parents");
    },
  );

  it("holds a commit with two parents that changes nothing against the first", () => {
    const judged = commit("a", { paths: [], parents: ["p", "side"] });
    expect(judge([judged]).accepted).toBe(false);
  });

  it.each([BASE_FILE, "docs/link"])(
    "holds a symlink or submodule at %s",
    (path) => {
      const judged = commit("a", { paths: [path], links: [path] });
      expect(reasonsOf(judged)).toContain(
        `changes a symlink or submodule at ${path}`,
      );
    },
  );
});

describe("judgeRange, the range as a whole", () => {
  const bad = commit("bad", { paths: [".mise.toml"] });

  it("accepts an empty range with no head to apply", () => {
    const verdict = judge([]);
    expect(verdict.accepted).toBe(true);
    expect(verdict.head).toBeUndefined();
  });

  it.each([
    ["a good commit before it", [commit("good"), bad]],
    ["a later green commit", [bad, commit("later")]],
    [
      "a later revert of it",
      [bad, commit("revert", { paths: [".mise.toml"] })],
    ],
    ["a later docs commit", [bad, commit("docs", { paths: ["docs/a.md"] })]],
  ])("holds the whole range, even with %s", (_case, commits) => {
    const verdict = judge(commits);
    expect(verdict.accepted).toBe(false);
    expect(verdict.held.map((one) => one.sha)).toContain("bad");
    expect(verdict.head).toBe(commits[commits.length - 1]?.sha);
  });

  it("names only the held commit", () => {
    const verdict = judge([commit("good"), bad, commit("later")]);
    expect(verdict.commits.map((one) => [one.sha, one.held])).toEqual([
      ["good", false],
      ["bad", true],
      ["later", false],
    ]);
  });

  it("holds a range with no applied commit, whatever its commits are", () => {
    for (const commits of [[], [commit("a")]]) {
      const verdict = judge(commits, { applied: undefined });
      expect(verdict.accepted).toBe(false);
      expect(verdict.reasons.join()).toContain("no applied commit");
    }
  });
});

describe("needsGitHubFacts", () => {
  const change = { parents: ["p"], links: [], paths: [BASE_FILE] };

  it("asks GitHub about a commit that changes an apply path and nothing that holds it", () => {
    expect(needsGitHubFacts(change)).toBe(true);
    expect(
      needsGitHubFacts({ ...change, paths: [BASE_FILE, "docs/a.md"] }),
    ).toBe(true);
  });

  it.each([
    ["changes only inert paths", { paths: ["docs/a.md"] }],
    ["changes a path on neither list", { paths: [BASE_FILE, ".mise.toml"] }],
    ["has two parents", { parents: ["p", "side"] }],
    ["changes a link", { links: [BASE_FILE] }],
  ])("does not ask about a commit that %s", (_case, overrides) => {
    expect(needsGitHubFacts({ ...change, ...overrides })).toBe(false);
  });
});
