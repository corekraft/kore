import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const WORKFLOW = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../.github/workflows/undercurrent-pattern-check.yml",
);
const workflow = readFileSync(WORKFLOW, "utf8");
const topLevel = workflow.slice(0, workflow.indexOf("\njobs:"));

describe("undercurrent-pattern-check workflow", () => {
  test("runs only for a pull request that changes apps/undercurrent", () => {
    expect(workflow).toContain(
      'on:\n  pull_request:\n    paths:\n      - "apps/undercurrent/**"\n',
    );
  });

  test("names its job undercurrent-pattern, so that no required context takes the name check", () => {
    expect(workflow).toMatch(/^jobs:\n  undercurrent-pattern:\n/m);
    expect(workflow).not.toMatch(/^  check:$/m);
    expect(workflow).not.toMatch(/^\s*name: check$/m);
  });

  test("sets HUSKY to 0 for the whole workflow, so npm ci runs no husky hook from the pull request", () => {
    expect(topLevel).toContain('env:\n  HUSKY: "0"\n');
  });

  test("sets safe.bareRepository to explicit through GIT_CONFIG variables, so a bare repository in the pull request cannot redirect git", () => {
    expect(topLevel).toContain(
      '  GIT_CONFIG_COUNT: "1"\n  GIT_CONFIG_KEY_0: safe.bareRepository\n  GIT_CONFIG_VALUE_0: explicit\n',
    );
  });

  test("holds no permission but reading the contents, and reads no repository secret", () => {
    expect(workflow).toMatch(/^permissions: \{\}$/m);
    expect(workflow).toContain("    permissions:\n      contents: read\n");
    expect(workflow).not.toMatch(
      /secrets\.|id-token|packages:|pull-requests:|contents: write/,
    );
  });

  test("fetches the present main before checking it out as the judge", () => {
    expect(workflow).toContain("git fetch origin main");
    expect(workflow).toContain(
      'echo "MAIN_SHA=$(git rev-parse origin/main)" >> "$GITHUB_ENV"',
    );
  });

  test("builds its tools from the present main, so a pull request cannot change the check that judges it", () => {
    expect(workflow).toContain(
      'git worktree add --detach "$RUNNER_TEMP/judge" "$MAIN_SHA"',
    );
  });

  test("computes the merge base from MAIN_SHA and HEAD_SHA, not the old event base SHA", () => {
    expect(workflow).toContain(
      'echo "BASE=$(git merge-base "$MAIN_SHA" "$HEAD_SHA")" >> "$GITHUB_ENV"',
    );
    expect(workflow).not.toContain("github.event.pull_request.base.sha");
  });

  test("judges each squash message with kore app-check on apps/undercurrent, against the merge base, with --identity-source", () => {
    expect(workflow).toContain(
      'app-check "$wt/apps/undercurrent" --base "$BASE" --identity-source',
    );
  });

  test("passes a squash message only on a report whose verdict is pass, so a silent run fails", () => {
    expect(workflow).toContain(
      `|| ! jq -e '.verdict == "pass"' "$report" > /dev/null; then`,
    );
  });

  test("judges the commit messages and the pull request body, the two messages the squash merge can write", () => {
    expect(workflow).toContain("commit-messages");
    expect(workflow).toContain("pull-request-body");
  });
});
