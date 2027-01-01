import { readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

const WORKFLOWS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../.github/workflows",
);

interface AppImagesJob {
  uses?: unknown;
  with?: { "images-folder"?: unknown };
}

const APP_IMAGES_USES =
  /^(?:corekraft\/kore\/\.github\/workflows\/app-images\.yml@\S+|\.\/\.github\/workflows\/app-images\.yml)$/;

const WORKFLOW = join(WORKFLOWS_DIR, "undercurrent-pattern-check.yml");

const workflow = readFileSync(WORKFLOW, "utf8");

const topLevel = workflow.slice(0, workflow.indexOf("\njobs:"));

type Step = { name?: string; run?: string };

const workflowDocument = parse(workflow) as {
  on?: { pull_request?: { types?: unknown } };
  jobs?: Record<string, { if?: string; steps?: Step[] }>;
};

const judgeJob = workflowDocument.jobs?.["undercurrent-pattern"];

function parsedStepRun(name: string): string {
  return judgeJob?.steps?.find((s) => s.name === name)?.run ?? "";
}

function jobRunsFor(action: string, changes: Record<string, unknown> = {}) {
  const source = (judgeJob?.if ?? "true")
    .replace(/github\.event\.action/g, "action")
    .replace(/github\.event\.changes\.(\w+)/g, "changes.$1")
    .replace(/'([^']*)'/g, '"$1"');

  const evaluate = new Function("action", "changes", `return (${source});`);

  return Boolean(evaluate(action, changes));
}

function step(name: string): string {
  const marker = `      - name: ${name}\n`;

  const start = workflow.indexOf(marker);

  if (start === -1) {
    return "";
  }

  const rest = workflow.slice(start + marker.length);

  const next = rest.search(/^      - name: /m);

  return next === -1
    ? workflow.slice(start)
    : workflow.slice(start, start + marker.length + next);
}

function declaredPublishedApps(): string[] {
  const match = workflow.match(/^      PUBLISHED_APPS: "([^"]+)"$/m);

  const value = match?.[1];

  if (value === undefined) {
    return [];
  }

  return value.split(/\s+/).filter(Boolean).sort();
}

function imagesFolders(text: string): string[] {
  const document = parse(text) as {
    jobs?: Record<string, AppImagesJob | null>;
  } | null;

  const folders: string[] = [];

  for (const job of Object.values(document?.jobs ?? {})) {
    if (typeof job?.uses !== "string" || !APP_IMAGES_USES.test(job.uses)) {
      continue;
    }

    const folder = job.with?.["images-folder"];

    if (typeof folder === "string") {
      folders.push(folder);
    }
  }

  return folders;
}

function callerPublishedApps(directory: string = WORKFLOWS_DIR): string[] {
  const folders: string[] = [];

  for (const name of readdirSync(directory).sort()) {
    if (!name.endsWith(".yml") && !name.endsWith(".yaml")) {
      continue;
    }

    const text = readFileSync(join(directory, name), "utf8");

    for (const folder of imagesFolders(text)) {
      if (folder.startsWith("apps/")) {
        folders.push(folder);
      }
    }
  }

  return [...new Set(folders)].sort();
}

const JUDGE_STEP =
  "Judge each changed published app on each squash message with the safety-pattern check, the identity source on";

const CHANGED_STEP =
  "Find the published app folders that the pull request changes";

describe("undercurrent-pattern-check trigger and identity", () => {
  test("runs for a pull request that changes any folder below apps", () => {
    expect(workflow).toContain(
      'on:\n  pull_request:\n    paths:\n      - "apps/**"\n',
    );

    expect(workflow).not.toContain('"apps/undercurrent/**"');
  });

  test("runs for an edit of the pull request title or body, so the check judges the text the merge writes", () => {
    expect(workflowDocument.on?.pull_request?.types).toEqual([
      "opened",
      "synchronize",
      "reopened",
      "edited",
    ]);

    expect(jobRunsFor("edited", { title: { from: "old title" } })).toBe(true);

    expect(jobRunsFor("edited", { body: { from: "old body" } })).toBe(true);
  });

  test("starts no run for an edit of the base branch alone", () => {
    expect(jobRunsFor("edited", { base: {} })).toBe(false);
  });

  test("still runs for a new push to the pull request head", () => {
    expect(jobRunsFor("synchronize")).toBe(true);
  });

  test("names its job undercurrent-pattern, so that no required context takes the name check", () => {
    expect(workflow).toMatch(/^jobs:\n  undercurrent-pattern:\n/m);

    expect(workflow).not.toMatch(/^  check:$/m);

    expect(workflow).not.toMatch(/^\s*name: check$/m);
  });

  test("runs one job, so it judges each changed published app one after the other", () => {
    const jobs = workflow.slice(workflow.indexOf("\njobs:") + 1);

    expect(jobs.match(/^  [a-z][a-z0-9-]*:\s*$/gm)).toEqual([
      "  undercurrent-pattern:",
    ]);

    expect(workflow).not.toMatch(/^    needs:/m);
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
});

describe("undercurrent-pattern-check git steps", () => {
  test("fetches main into refs/remotes/origin/main, and ends the step red when rev-parse fails", () => {
    expect(parsedStepRun("Fetch the present main")).toBe(`set -euo pipefail
git fetch origin +refs/heads/main:refs/remotes/origin/main
main_sha="$(git rev-parse --verify refs/remotes/origin/main)" || { echo "git rev-parse cannot read refs/remotes/origin/main, so the check has no present main. Check that the fetch above reached origin main, then push again." >&2; exit 1; }
echo "MAIN_SHA=$main_sha" >> "$GITHUB_ENV"
`);
  });

  test("ends the merge-base step red when git merge-base fails, before it writes BASE", () => {
    expect(parsedStepRun("Find the merge base of the pull request"))
      .toBe(`set -euo pipefail
base="$(git merge-base "$MAIN_SHA" "$HEAD_SHA")" || { echo "git merge-base failed for main at $MAIN_SHA and the head $HEAD_SHA, so the check has no base. Check that both commits are in the checkout, then push again." >&2; exit 1; }
echo "BASE=$base" >> "$GITHUB_ENV"
`);
  });

  test("compares each app with --ignore-submodules=none, so a changed submodule entry cannot hide", () => {
    expect(parsedStepRun(CHANGED_STEP)).toContain(
      'git -C "$GITHUB_WORKSPACE" diff --quiet --ignore-submodules=none "$BASE" "$HEAD_SHA" -- "$app/" || status=$?',
    );
  });
});

describe("images-folders helper", () => {
  test("finds a local-form app-images.yml caller and returns its app folder", () => {
    const localCaller = [
      "jobs:",
      "  images:",
      "    uses: ./.github/workflows/app-images.yml",
      "    with:",
      "      images-folder: apps/undercurrent",
      "",
    ].join("\n");

    expect(imagesFolders(localCaller)).toEqual(["apps/undercurrent"]);
  });

  test("finds a caller whose quoted uses value has a comment behind it", () => {
    const quotedCaller = [
      "jobs:",
      "  images:",
      '    uses: "./.github/workflows/app-images.yml" # the shared image build',
      "    with:",
      "      images-folder: apps/undercurrent",
      "",
    ].join("\n");

    expect(imagesFolders(quotedCaller)).toEqual(["apps/undercurrent"]);
  });

  test("reads a caller from a .yaml file as well as from a .yml file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "kore-workflow-callers-"));

    try {
      await writeFile(
        join(directory, "lanes-images.yml"),
        "jobs:\n  images:\n    uses: ./.github/workflows/app-images.yml\n    with:\n      images-folder: apps/lanes\n",
      );
      await writeFile(
        join(directory, "agent-runtime-images.yaml"),
        "jobs:\n  images:\n    uses: ./.github/workflows/app-images.yml\n    with:\n      images-folder: apps/agent-runtime\n",
      );

      expect(callerPublishedApps(directory)).toEqual([
        "apps/agent-runtime",
        "apps/lanes",
      ]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("declared published apps", () => {
  test("declares every published app folder, so a new caller fails until the workflow covers it", () => {
    const missing = callerPublishedApps().filter(
      (folder) => !declaredPublishedApps().includes(folder),
    );

    expect(
      missing,
      `published app folders missing from PUBLISHED_APPS: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  test("declares no app folder without a publish workflow that calls app-images.yml", () => {
    const extra = declaredPublishedApps().filter(
      (folder) => !callerPublishedApps().includes(folder),
    );

    expect(
      extra,
      `PUBLISHED_APPS names app folders with no app-images.yml caller: ${extra.join(", ")}`,
    ).toEqual([]);
  });

  test("computes the merge base from MAIN_SHA and HEAD_SHA, not the old event base SHA", () => {
    expect(workflow).toContain(
      'base="$(git merge-base "$MAIN_SHA" "$HEAD_SHA")" || {',
    );

    expect(workflow).toContain('echo "BASE=$base" >> "$GITHUB_ENV"');

    expect(workflow).not.toContain("github.event.pull_request.base.sha");
  });

  test("prints nothing needs the check and skips the judge for a change in no published app", () => {
    const changed = step(CHANGED_STEP);

    expect(changed).toContain("Nothing needs the pattern check");

    expect(changed).toContain('echo "apps=" >> "$GITHUB_OUTPUT"');

    const gated = [
      "Check out main as the judge, so the pull request cannot change the check",

      "Install the tools of main",

      "Build the kore executable of main",

      "Build the squash messages that the merge can write",

      JUDGE_STEP,
    ];

    for (const name of gated) {
      expect(
        step(name),
        `${name} must be skipped when no published app changes`,
      ).toContain("if: steps.changed.outputs.apps != ''");
    }
  });
});

describe("undercurrent-pattern-check judge", () => {
  test("fetches the present main before checking it out as the judge", () => {
    expect(workflow).toContain(
      "git fetch origin +refs/heads/main:refs/remotes/origin/main",
    );
  });

  test("builds its tools from the present main, so a pull request cannot change the check", () => {
    expect(workflow).toContain(
      'git worktree add --detach "$RUNNER_TEMP/judge" "$MAIN_SHA"',
    );

    expect(workflow).toContain(
      "JUDGE_MODULE: ${{ runner.temp }}/judge/tools/kore/dist/src/delivery/pull-request-pattern.js",
    );

    expect(workflow).toContain(
      "KORE: ${{ runner.temp }}/judge/tools/kore/dist/src/cli/cli.js",
    );
  });

  test("judges each changed published app on both squash messages with kore app-check against the merge base and the identity source", () => {
    const judge = step(JUDGE_STEP);

    expect(judge).toContain("CHANGED_APPS: ${{ steps.changed.outputs.apps }}");

    expect(judge).toContain("for app in $CHANGED_APPS; do");

    expect(judge).toContain(
      "for name in commit-messages pull-request-body; do",
    );

    expect(judge).toContain(
      'app-check "$wt/$app" --base "$BASE" --identity-source',
    );

    expect(judge).toContain('slug="${app//\\//-}"');

    expect(judge).toContain('wt="$RUNNER_TEMP/squash-$slug-$name"');

    expect(judge).toContain('report="$RUNNER_TEMP/report-$slug-$name.json"');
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

  test("a failure names the app, the squash message and the findings", () => {
    const judge = step(JUDGE_STEP);

    expect(judge).toContain('cat "$report" >&2');

    expect(judge).toContain(
      "undercurrent-pattern-check did not pass on the $name squash message for $app",
    );
  });
});
