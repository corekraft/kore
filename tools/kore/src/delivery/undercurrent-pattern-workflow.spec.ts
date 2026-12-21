import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const WORKFLOW = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../.github/workflows/undercurrent-pattern-check.yml",
);
const workflow = readFileSync(WORKFLOW, "utf8");

describe("undercurrent-pattern-check workflow", () => {
  test("runs only for a pull request that changes apps/undercurrent", () => {
    expect(workflow).toContain(
      'on:\n  pull_request:\n    paths:\n      - "apps/undercurrent/**"\n',
    );
  });

  test("holds no permission but reading the contents, and reads no repository secret", () => {
    expect(workflow).toMatch(/^permissions: \{\}$/m);
    expect(workflow).toContain("    permissions:\n      contents: read\n");
    expect(workflow).not.toMatch(
      /secrets\.|id-token|packages:|pull-requests:|contents: write/,
    );
  });

  test("builds its tools from main, so a pull request cannot change the check that judges it", () => {
    expect(workflow).toContain(
      'git worktree add --detach "$RUNNER_TEMP/judge" "$BASE_SHA"',
    );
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
