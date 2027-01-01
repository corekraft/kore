import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "./node-test-shim.mjs";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const workflows = join(root, ".github", "workflows");
const actionTags = JSON.parse(
  readFileSync(join(root, "infra", "catalog", "versions.yaml"), "utf8"),
).actions;
const check = () => readFileSync(join(workflows, "check.yml"), "utf8");
const integration = () =>
  readFileSync(join(workflows, "integration.yml"), "utf8");

const FULL_SHA = /^[0-9a-f]{40}$/;
const OWN_WORKFLOW = /^corekraft\/kore\/\.github\/workflows\/[\w.-]+\.ya?ml$/;

function pinRefusal(line) {
  const match = line.match(/uses: ([^@\s]+)@(\S+)\s*$/);
  if (match === null) {
    return "no pinned reference: write uses: <action>@<40-hex commit SHA>";
  }
  const [, action, ref] = match;
  if (!FULL_SHA.test(ref)) {
    return `${action}@${ref} is not a full 40-hex commit SHA`;
  }
  if (action.startsWith("corekraft/kore/")) {
    return OWN_WORKFLOW.test(action)
      ? null
      : `${action} is not a reusable workflow of corekraft/kore`;
  }
  return /^v\d+\.\d+\.\d+$/.test(actionTags[action] ?? "")
    ? null
    : `${action} has no release tag in versions.yaml`;
}

test("every third-party action is pinned by full commit SHA, with its release tag in versions.yaml, and a reusable workflow of corekraft/kore by full commit SHA, with no comment on the line", () => {
  const files = readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f));
  assert.ok(files.length > 0);
  for (const file of files) {
    const uses = readFileSync(join(workflows, file), "utf8")
      .split("\n")
      .filter((line) => /^\s*-?\s*uses:/.test(line));
    for (const line of uses) {
      assert.equal(pinRefusal(line), null, `${file}: ${line.trim()}`);
    }
  }
});

const OWN_SHA = "e2f6bc2ea7688d545e2f39cc6651d06ab6f82710";
const OWN_CALL = "corekraft/kore/.github/workflows/app-images.yml";

test("a reusable workflow of corekraft/kore passes the pin test at a full commit SHA", () => {
  assert.equal(pinRefusal(`    uses: ${OWN_CALL}@${OWN_SHA}`), null);
});

test("a reusable workflow of corekraft/kore fails the pin test on a branch", () => {
  assert.notEqual(pinRefusal(`    uses: ${OWN_CALL}@main`), null);
});

test("a reusable workflow of corekraft/kore fails the pin test on a tag", () => {
  assert.notEqual(pinRefusal(`    uses: ${OWN_CALL}@v1.2.3`), null);
});

test("a reusable workflow of corekraft/kore fails the pin test on a short ref", () => {
  assert.notEqual(pinRefusal(`    uses: ${OWN_CALL}@e2f6bc2`), null);
});

test("the workflow runs on pull requests and pushes to main only", () => {
  const text = check();
  assert.match(
    text,
    /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/m,
  );
});

const pullRequestWorkflows = [
  "check.yml",
  "integration.yml",
  "pr-declaration.yml",
];

function concurrencyOf(file) {
  const text = readFileSync(join(workflows, file), "utf8");
  const match = text.match(
    /^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: (.+)\n/m,
  );
  assert.ok(match, `${file} has a concurrency group`);
  const [, group, cancel] = match;
  assert.match(group, /^\$\{\{ .+ \}\}-\$\{\{ .+ \}\}$/, file);
  const expression = cancel.match(/^\$\{\{ (.+) \}\}$/)?.[1];
  assert.ok(expression, `${file} cancels in progress by an expression`);
  return {
    workflow: text.match(/^name: (.+)$/m)[1],
    group,
    cancel: expression,
  };
}

function runOf(file, event) {
  const { workflow, group, cancel } = concurrencyOf(file);
  const github = {
    workflow,
    run_id: event.runId,
    event_name: event.name,
    event: { pull_request: { number: event.pullRequest ?? null } },
  };
  const evaluate = (expression) =>
    new Function("github", `return (${expression.replaceAll("'", '"')});`)(
      github,
    );
  return {
    group: group.replace(/\$\{\{ (.+?) \}\}/g, (_, expression) =>
      String(evaluate(expression)),
    ),
    cancelInProgress: evaluate(cancel),
  };
}

test("each pull request workflow groups its runs by workflow name and pull request number, with the documented expressions", () => {
  for (const file of pullRequestWorkflows) {
    assert.match(
      readFileSync(join(workflows, file), "utf8"),
      /^concurrency:\n {2}group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.run_id \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/m,
      file,
    );
  }
});

test("a newer head of a pull request cancels the older runs of that pull request, in each pull request workflow", () => {
  for (const file of pullRequestWorkflows) {
    const older = runOf(file, {
      name: "pull_request",
      pullRequest: 7,
      runId: 1,
    });
    const newer = runOf(file, {
      name: "pull_request",
      pullRequest: 7,
      runId: 2,
    });
    assert.equal(older.group, newer.group, file);
    assert.equal(older.cancelInProgress, true, file);
  }
});

test("a run of one pull request never cancels a run of another pull request", () => {
  for (const file of pullRequestWorkflows) {
    const one = runOf(file, { name: "pull_request", pullRequest: 7, runId: 1 });
    const other = runOf(file, {
      name: "pull_request",
      pullRequest: 8,
      runId: 2,
    });
    assert.notEqual(one.group, other.group, file);
  }
});

test("a push to main and a manual run are never cancelled, and each run gets a group of its own, so no later run supersedes it", () => {
  for (const file of ["check.yml", "integration.yml"]) {
    const first = runOf(file, { name: "push", runId: 10 });
    const second = runOf(file, { name: "push", runId: 11 });
    assert.equal(first.cancelInProgress, false, file);
    assert.equal(second.cancelInProgress, false, file);
    assert.notEqual(first.group, second.group, file);
  }
  const manual = runOf("integration.yml", {
    name: "workflow_dispatch",
    runId: 12,
  });
  assert.equal(manual.cancelInProgress, false);
  assert.notEqual(
    manual.group,
    runOf("integration.yml", { name: "workflow_dispatch", runId: 13 }).group,
  );
});

test("the workflows are read-only and use no secrets", () => {
  for (const text of [check(), full()]) {
    assert.match(text, /^permissions:\n {2}contents: read\n/m);
    assert.doesNotMatch(text, /secrets\./);
  }
});

const full = () => readFileSync(join(workflows, "full.yml"), "utf8");
const installSteps = [
  "npm ci --prefix tools/kore",
  "npm ci --prefix tools/harness",
  "mise run harness-build",
];
const staticCheckSteps = [
  ["Typecheck", "tools_static", "npm --prefix tools/kore run check"],
  ["Harness typecheck and lint", "tools_static", "mise run harness-check"],
  [
    "Kore unit specs hook",
    "tools_static",
    ".claude/hooks/harness.sh hook unit-specs --package tools/kore",
  ],
  [
    "Harness unit specs hook",
    "tools_static",
    ".claude/hooks/harness.sh hook unit-specs --package tools/harness",
  ],
  [
    "Skill links",
    "hooks_static",
    ".claude/hooks/harness.sh hook skill-links --strict",
  ],
  [
    "Workflow permissions",
    "hooks_static",
    ".claude/hooks/harness.sh hook workflow-permissions --strict",
  ],
  [
    "Settings deny list",
    "hooks_static",
    ".claude/hooks/harness.sh guardrail deny --check",
  ],
  ["Policy tests", "policy_static", "mise run test-opa"],
  ["Gatekeeper policy tests", "policy_static", "mise run test-gatekeeper"],
  ["Test Prometheus rules", "policy_static", "mise run test-promtool"],
  ["Validate OpenTofu stacks", "tofu_static", "mise run validate-tofu"],
].map(([name, output, run]) => ({ name, output, run }));
const staticFilters = {
  tools_static:
    "^(tools/(kore|harness)/|\\.mise\\.toml$|\\.github/workflows/check\\.yml$)",
  hooks_static:
    "^(skills/|\\.claude/|\\.codex/|\\.github/workflows/|tools/harness/src/|\\.mise\\.toml$)",
  policy_static:
    "^(infra/policies/|infra/charts/image-policy/|infra/charts/service-observability/|infra/observability/config/|\\.mise\\.toml$|\\.github/workflows/check\\.yml$)",
  tofu_static: "^(infra/tofu/|\\.github/workflows/check\\.yml$)",
};
const checkNeeds = new RegExp(
  `^ {4}needs:\\n${[
    "fast",
    "scan",
    "changes",
    "release-images-build",
    "secrets-api-image-build",
    "flag-service",
    "flag-service-agent",
    "flag-service-flagger",
    "barrel-rule",
    "validate-catalogs",
    "undercurrent",
    "static-checks",
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "knowledge-base",
    "base-image-node-version",
  ]
    .map((job) => ` {6}- ${job}\\n`)
    .join("")} {4}if: always\\(\\)$`,
  "m",
);
const checkJob = (name) =>
  check()
    .split(/^ {2}(?=[\w-]+:\n)/m)
    .find((block) => block.startsWith(`${name}:\n`)) ?? "";
const filterOf = (output) => {
  const match = check().match(
    new RegExp(`${output}=false\\n\\s+if grep -qE '([^']+)'`),
  );
  assert.ok(match, `check.yml has no ${output} path filter`);
  return match[1];
};

test("full.yml runs every full-suite check the commit and stop hooks run, in order", () => {
  const runs = [...full().matchAll(/^\s+run: ([^|].*)$/gm)].map((m) => m[1]);
  assert.deepEqual(runs, [
    ...installSteps,
    "mise run test-kore-shard",
    ...installSteps,
    "mise run test-kore-shard",
    ...installSteps,
    "mise run test-kore-jobs",
    "mise run test-kore-merge",
    ...installSteps,
    "mise run harness-test-shard",
    ...installSteps,
    "mise run harness-test-shard",
    ...installSteps,
    "mise run harness-test-merge",
    ...installSteps,
    "npm --prefix tools/kore run check",
    "mise run test-hooks",
    "mise run harness-check",
    "mise run test-opa",
    "mise run test-gatekeeper",
    "mise run test-promtool",
    "mise run validate",
    "mise run validate-tofu",
    "mise run kb-check -- --strict",
    "mise run test-flagger",
    "mise run test-session-mapper",
    "mise run test-grants",
    "mise run test-lanes",
    "mise run test-credential-provider",
    "mise run test-agent-runtime",
  ]);
});

test("check.yml and full.yml each run the Lanes tests through mise run test-lanes, so dropping that step fails this test", () => {
  for (const [name, text] of [
    ["check.yml", check()],
    ["full.yml", full()],
  ]) {
    const runs = [...text.matchAll(/^\s+run: ([^|].*)$/gm)].map((m) => m[1]);
    assert.ok(
      runs.includes("mise run test-lanes"),
      `${name} runs no mise run test-lanes, so the Lanes tests never run there. Add a step with run: mise run test-lanes`,
    );
  }
});

test("check.yml and full.yml each run mise run test-agent-runtime and count its Gradle results", () => {
  for (const [name, text, command] of [
    ["check.yml", check(), "mise run test-agent-runtime"],
    ["full.yml", full(), "mise run test-agent-runtime"],
  ]) {
    const runs = [...text.matchAll(/^\s+run: ([^|].*)$/gm)].map((m) => m[1]);
    assert.ok(
      runs.includes(command),
      `${name} runs no ${command}, so the Agent runtime tests never run there. Add a step with run: ${command}`,
    );
    const count = text.match(
      /- name: Count the Agent runtime tests from the Gradle results\n {8}if: always\(\)\n {8}run: \|\n([\s\S]*?)(?=\n {6}- name:|\n\S|\n {2}\S|$)/,
    );
    assert.ok(
      count !== null &&
        count[1].includes("apps/agent-runtime/build/test-results/test/*.xml"),
      `${name} has no step named Count the Agent runtime tests from the Gradle results with if: always() that reads apps/agent-runtime/build/test-results/test/*.xml. Add it after the Agent runtime test step`,
    );
  }
});

const flagServiceJobs = [
  "flag-service",
  "flag-service-agent",
  "flag-service-flagger",
];
const flagServiceGate = () => {
  const step =
    checkJob("check")
      .split(
        "      - name: Fail unless every changed flag service job ran and passed\n",
      )[1]
      ?.split("\n      - name:")[0] ?? "";
  const body = step.split("        run: |\n")[1] ?? "";
  return body.replace(/^ {10}/gm, "");
};

const runFlagServiceGate = ({ flagService, results }) => {
  const needs = Object.fromEntries(
    Object.entries(results).map(([job, result]) => [job, { result }]),
  );
  const run = spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", flagServiceGate()],
    {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        NEEDS: JSON.stringify(needs),
        FLAG_SERVICE: flagService,
      },
    },
  );
  return { status: run.status, stdout: run.stdout };
};

const flagServiceResults = (overrides) =>
  Object.fromEntries(
    flagServiceJobs.map((job) => [job, overrides[job] ?? "success"]),
  );

test("the flag service gate passes when flag_service is false, whatever the flag service jobs did", () => {
  const run = runFlagServiceGate({
    flagService: "false",
    results: flagServiceResults({
      "flag-service": "skipped",
      "flag-service-agent": "skipped",
      "flag-service-flagger": "skipped",
    }),
  });
  assert.equal(run.status, 0);
  assert.equal(
    run.stdout,
    "flag_service is false, so the flag service jobs do not apply.\n",
  );
});

test("the flag service gate passes when flag_service is true and every flag service job succeeded", () => {
  const run = runFlagServiceGate({
    flagService: "true",
    results: flagServiceResults({}),
  });
  assert.equal(run.status, 0);
  assert.equal(run.stdout, "Every changed flag service job ran and passed.\n");
});

test("the flag service gate fails and names the job when flag_service is true and one flag service job failed, was cancelled, was skipped or is missing", () => {
  for (const job of flagServiceJobs) {
    for (const result of ["failure", "cancelled", "skipped", "missing"]) {
      const results = flagServiceResults({ [job]: result });
      if (result === "missing") delete results[job];
      const run = runFlagServiceGate({ flagService: "true", results });
      assert.equal(run.status, 1, `${job} ${result} passed the gate`);
      assert.equal(run.stdout, `${job}: ${result}\n`);
    }
  }
});

test("check.yml runs the Gradle job when a change touches only apps/agent-runtime/", () => {
  const filter = check().match(
    /^ +if grep -qE '(\^\(apps\/flagger\/[^']*)' <<<"\$changed"; then\n +flag_service=true$/m,
  );
  assert.ok(
    filter !== null,
    "check.yml has no flag_service path filter that starts at apps/flagger/. Restore the grep -qE line that sets flag_service=true",
  );
  assert.ok(
    filter[1].includes("apps/agent-runtime/"),
    "The flag_service path filter of check.yml omits apps/agent-runtime/, so a change to that app alone skips the Agent runtime tests. Add apps/agent-runtime/ to the grep -qE alternation",
  );
});

test("the test-kore-shard task leaves KORE_TEST_WORKERS to its CI job, so the test_workers input of full.yml reaches the shard", () => {
  const task = readFileSync(join(root, ".mise.toml"), "utf8").match(
    /^\[tasks\.test-kore-shard\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/m,
  );
  assert.ok(task, ".mise.toml has no task test-kore-shard");
  assert.doesNotMatch(
    task[1],
    /KORE_TEST_WORKERS/,
    "the task test-kore-shard sets KORE_TEST_WORKERS in its env, and a task env overrides the job env, so the test_workers input of full.yml does not reach the shard. Delete the env line of the task",
  );
});

const mergeStep = "      - name: Merge origin/main into the branch\n";

const fullJob = (name) =>
  full()
    .split(/^ {2}(?=[\w-]+:\n)/m)
    .find((job) => job.startsWith(`${name}:\n`)) ?? "";

const mergeStepBody = (job) =>
  job
    .slice(job.indexOf(mergeStep) + mergeStep.length)
    .split(/^      - name:/m)[0];

test("each full.yml job that runs tests merges origin/main into the branch after its checkout and before its installs", () => {
  for (const name of [
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "unit-harness-shard-1",
    "unit-harness-shard-2",
    "unit-harness-merge",
    "static-checks",
  ]) {
    const job = fullJob(name);
    const merge = job.indexOf(mergeStep);
    assert.ok(
      merge >= 0,
      `${name} has a step named Merge origin/main into the branch`,
    );
    assert.ok(
      merge > job.indexOf("uses: actions/checkout@"),
      `${name} merges after its checkout`,
    );
    assert.ok(
      merge < job.indexOf("npm ci --prefix tools/kore"),
      `${name} merges before its installs, so the installs read the merged tree`,
    );
  }
});

const pinnedMergeJobs = [
  "unit-kore-shard-1",
  "unit-kore-shard-2",
  "unit-kore",
  "unit-harness-shard-1",
  "unit-harness-shard-2",
  "unit-harness-merge",
];

test("the merge step is local: it never pushes, and it names the cause and the fix when the branch conflicts with main", () => {
  for (const name of [
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "unit-harness-shard-1",
    "unit-harness-shard-2",
    "unit-harness-merge",
    "static-checks",
  ]) {
    const body = mergeStepBody(fullJob(name));
    assert.doesNotMatch(body, /git push/, `${name} never pushes the merge`);
    if (pinnedMergeJobs.includes(name)) {
      assert.match(
        body,
        /^ {10}MAIN: \$\{\{ needs\.pin-main\.outputs\.commit \}\}$/m,
        `${name} reads the commit that pin-main recorded`,
      );
      assert.match(body, /git merge --no-edit --no-ff "\$MAIN"/, name);
      assert.doesNotMatch(body, /--no-ff origin\/main/, name);
    } else {
      assert.match(body, /git merge --no-edit --no-ff origin\/main/, name);
    }
    assert.match(body, /branch conflicts with main/, name);
    assert.match(body, /git diff --name-only --diff-filter=U/, name);
    assert.match(
      body,
      /merge origin\/main into the branch, never rebase/,
      name,
    );
  }
});

test("the full job runs no tests and so merges nothing", () => {
  assert.doesNotMatch(fullJob("full"), /Merge origin\/main/);
});

test("a first job of full.yml records the commit of origin/main, and the shard and merge jobs merge exactly that commit", () => {
  const text = full();
  assert.ok(
    text.indexOf("\n  pin-main:\n") < text.indexOf("\n  unit-kore:\n"),
    "pin-main is the first job of full.yml",
  );
  const pin = fullJob("pin-main");
  assert.match(
    pin,
    /^ {4}outputs:\n {6}commit: \$\{\{ steps\.main\.outputs\.commit \}\}$/m,
  );
  assert.match(pin, /^ {8}id: main$/m);
  assert.match(
    pin,
    /echo "commit=\$\(git rev-parse origin\/main\)" >> "\$GITHUB_OUTPUT"/,
  );
  assert.match(pin, /^ {10}fetch-depth: 0$/m);
  assert.doesNotMatch(pin, /Merge origin\/main/);
  for (const name of pinnedMergeJobs) {
    const job = fullJob(name);
    assert.match(
      job,
      /^ {4}needs: \[.*\bpin-main\b.*\]$/m,
      `${name} needs pin-main`,
    );
    assert.match(
      job,
      /^ {10}MAIN: \$\{\{ needs\.pin-main\.outputs\.commit \}\}$/m,
      name,
    );
    assert.match(
      job,
      /commit=\$\(git rev-parse --verify "\$MAIN\^\{commit\}"\)/,
      `${name} records the commit it merges`,
    );
  }
});

test("check.yml runs the fast set, the scans and the release image build only", () => {
  const text = check();
  assert.match(
    text,
    /^ {10}printf '%s\\n' "\$files" \| xargs -d '\\n' mise run test-related$/m,
  );
  const runs = [...text.matchAll(/^\s+run: ([^|].*)$/gm)].map((m) => m[1]);
  assert.deepEqual(runs, [
    "bash .github/scripts/resolve-check-range.sh",
    ...installSteps,
    'mise run lint:unit-spec-mocks -- --base "$BASE_SHA" --head "$HEAD_SHA"',
    "mise run lint:comments",
    "mise run lint:yaml-flow",
    "mise run lint:yaml-scalars",
    "bash .github/scripts/resolve-check-range.sh",
    "mise run scan",
    "npm ci --prefix tools/kore",
    "mise run test-integration-scanner-options",
    "mise exec python@3.13.5 -- python3 -B -m unittest discover -s tools/image-secret-scan",
    "bash .github/scripts/resolve-check-range.sh",
    "bash .github/scripts/build-release-images.sh",
    "docker build --file apps/secrets-api/Dockerfile --tag kore-check/secrets-api:check .",
    "mise exec java@temurin-25.0.2+10.0.LTS -- mise run test-undercurrent",
    "npm exec -- playwright-core install chromium-headless-shell",
    "npm run test:layout",
    "mise run test-lanes",
    "mise run test-grants",
    "mise run test-session-mapper",
    "mise run test-agent-runtime",
    "mise run test-flagger",
    "mise run test-credential-provider",
    "npm ci --prefix tools/kore",
    "npm ci --prefix tools/harness",
    "mise run test-barrel-rule",
    "npm ci --prefix tools/kore",
    "mise run validate",
    ...installSteps,
    ...staticCheckSteps.map((step) => step.run),
    ...installSteps,
    "mise run test-kore-shard",
    ...installSteps,
    "mise run test-kore-shard",
    ...installSteps,
    "mise run test-kore-merge",
    ...installSteps,
  ]);
});

test("the undercurrent job installs the browser and then runs the layout test, with no way to skip it", () => {
  const text = check();
  const job = text.slice(
    text.indexOf("\n  undercurrent:\n"),
    text.indexOf("\n  flag-service:\n"),
  );
  const checks = job.indexOf("mise run test-undercurrent");
  const install = job.indexOf(
    "run: npm exec -- playwright-core install chromium-headless-shell",
  );
  const layout = job.indexOf("run: npm run test:layout");
  assert.ok(checks > 0, "the job runs the Undercurrent checks");
  assert.ok(install > checks, "the browser install follows the checks");
  assert.ok(layout > install, "the layout test follows the browser install");
  assert.doesNotMatch(job.slice(checks), /^\s+(if|continue-on-error):/m);
});

test("the flag-service job of check.yml and of full.yml each has timeout-minutes 25", () => {
  const files = {
    "check.yml": check(),
    "full.yml": readFileSync(join(workflows, "full.yml"), "utf8"),
  };
  for (const [file, text] of Object.entries(files)) {
    const match = text.match(
      /\n  flag-service:\n(?:.*\n)*?    timeout-minutes: (\d+)\n/,
    );
    assert.equal(
      match?.[1],
      "25",
      `${file}: the flag-service job needs timeout-minutes: 25`,
    );
  }
});

test("check.yml runs the type-aware lint of each changed package only when the type-aware-lint-in-ci flag is on", () => {
  const text = check();
  const start = text.indexOf(
    "      - name: Type-aware lint of each changed package",
  );
  const end = text.indexOf("      - name: Audit unit spec mocks");
  assert.ok(start > 0 && end > start, "check.yml has no type-aware lint step");
  assert.equal(
    text.slice(start, end),
    [
      "      - name: Type-aware lint of each changed package",
      "        env:",
      "          BASE_SHA: ${{ steps.range.outputs.base }}",
      "          HEAD_SHA: ${{ steps.range.outputs.head }}",
      "        run: |",
      '          on="$(node --input-type=module -e \'import { readTypeAwareLintInCi } from "./tools/kore/.husky/type-aware-lint-flag.mjs"; process.stdout.write(String(readTypeAwareLintInCi(process.cwd())))\')"',
      '          if [ "$on" != "true" ]; then',
      '            echo "type-aware-lint-in-ci is off: check runs no type-aware lint here."',
      "            exit 0",
      "          fi",
      '          files="$(git diff --name-only --diff-filter=ACMR "$BASE_SHA" "$HEAD_SHA")"',
      '          if printf \'%s\\n\' "$files" | grep -q "^tools/kore/"; then',
      "            npm --prefix tools/kore run lint:ci",
      "          fi",
      '          if printf \'%s\\n\' "$files" | grep -q "^tools/harness/"; then',
      "            npm --prefix tools/harness run lint",
      "          fi",
      "",
    ].join("\n"),
  );
});

test("the kore lint:ci script lints src and integration, a wider file set only the flag-on check run uses", () => {
  const pkg = JSON.parse(
    readFileSync(join(root, "tools", "kore", "package.json"), "utf8"),
  );
  assert.equal(
    pkg.scripts["lint:ci"],
    "oxlint --type-aware --deny-warnings src integration",
  );
});

test("the kore lint script keeps the text it has on main while the flag is off, so test-related lints the same files", () => {
  const pkg = JSON.parse(
    readFileSync(join(root, "tools", "kore", "package.json"), "utf8"),
  );
  assert.equal(
    pkg.scripts.lint,
    "oxlint --type-aware --deny-warnings src/**/*.ts integration",
  );
});

test("full.yml is dispatch-only, so a pull request or a push never runs the full suites", () => {
  assert.match(full(), /^on:\n {2}workflow_dispatch:\n/m);
  assert.doesNotMatch(full(), /^ {2}(?:push|pull_request|schedule):/m);
});

const REFUSES_DISPATCH_FIRST =
  /^ {4}steps:\n {6}- name: Refuse a dispatch on a branch that check does not run on\n {8}env:\n {10}EVENT_NAME: \$\{\{ github\.event_name \}\}\n {10}REF_NAME: \$\{\{ github\.ref_name \}\}\n {10}DEFAULT_BRANCH: main\n {10}RELEASE_BRANCH: release-please--branches--main\n {8}run: \|\n {10}if \[ "\$EVENT_NAME" = workflow_dispatch \]/m;

function jobBlocks(text) {
  return text
    .slice(text.indexOf("\njobs:\n"))
    .split(/^(?= {2}[\w-]+:\n)/m)
    .slice(1);
}

test("a dispatch never posts a passing check on an ordinary branch", () => {
  assert.match(check(), checkNeeds);
  assert.match(check(), /^on:\n[\s\S]*?\n {2}workflow_dispatch:\n/m);
  const blocks = jobBlocks(check());
  assert.ok(blocks.length > 0, "check.yml has jobs");
  for (const block of blocks) {
    const job = block.match(/^ {2}([\w-]+):/)[1];
    assert.match(
      block,
      REFUSES_DISPATCH_FIRST,
      `check.yml job ${job} refuses a dispatch on an ordinary branch as its first step`,
    );
  }
});

test("the barrel-rule test runs in the PR check, and check waits for it, when a PR changes a directory under src", () => {
  assert.match(
    check(),
    /^ {6}barrel_rule: \$\{\{ steps\.filter\.outputs\.barrel_rule \}\}$/m,
  );
  const job =
    check()
      .split(/^ {2}(?=[\w-]+:\n)/m)
      .find((block) => block.startsWith("barrel-rule:\n")) ?? "";
  assert.match(job, /^ {4}needs: changes$/m);
  assert.match(
    job,
    /^ {4}if: needs\.changes\.outputs\.barrel_rule == 'true'$/m,
  );
  assert.match(job, /^ {8}run: mise run test-barrel-rule$/m);
  assert.match(check(), checkNeeds);
});

test("the barrel-rule test runs in the PR check when a PR changes one of its test files, a package.json or a package-lock.json", () => {
  const match = check().match(/barrel_rule=false\n\s+if grep -qE '([^']+)'/m);
  assert.ok(match, "check.yml has no barrel_rule path filter");
  const filter = new RegExp(match[1]);
  for (const path of [
    "tools/kore/tests/barrel-rule.test.mjs",
    "tools/kore/tests/incremental-typecheck.test.mjs",
    "tools/harness/tests/barrel-rule.test.mjs",
    "tools/kore/package.json",
    "tools/harness/package.json",
    "tools/kore/package-lock.json",
    "tools/harness/package-lock.json",
  ]) {
    assert.match(path, filter, path);
  }
  assert.doesNotMatch("tools/kore/README.md", filter);
});

test("the catalog validation runs in the PR check, and check waits for it, when a PR changes apps/, infra/, tools/kore/src/ or the mise tasks", () => {
  assert.match(
    check(),
    /^ {6}validate_catalogs: \$\{\{ steps\.filter\.outputs\.validate_catalogs \}\}$/m,
  );
  const job =
    check()
      .split(/^ {2}(?=[\w-]+:\n)/m)
      .find((block) => block.startsWith("validate-catalogs:\n")) ?? "";
  assert.match(job, /^ {4}needs: changes$/m);
  assert.match(
    job,
    /^ {4}if: needs\.changes\.outputs\.validate_catalogs == 'true'$/m,
  );
  assert.match(job, /^ {8}run: mise run validate$/m);
  assert.match(check(), checkNeeds);
  assert.equal(
    filterOf("validate_catalogs"),
    "^(apps/|infra/|tools/kore/src/|\\.mise\\.toml$|\\.github/workflows/check\\.yml$)",
  );
  const filter = new RegExp(filterOf("validate_catalogs"));
  for (const path of [
    "infra/catalog/components.yaml",
    "infra/environments/prod/environment.yaml",
    "infra/hosts/vps/port-table.yaml",
    "tools/kore/src/config/validate.ts",
    "apps/flagger/build.gradle.kts",
  ]) {
    assert.match(path, filter, path);
  }
  assert.doesNotMatch("docs/a.md", filter);
});

test("the static checks of full.yml run in the PR check, each one only when a PR changes a path it reads", () => {
  const filterBlock = check().slice(check().indexOf("- id: filter"));
  for (const output of Object.keys(staticFilters)) {
    assert.match(
      check(),
      new RegExp(
        `^ {6}${output}: \\$\\{\\{ steps\\.filter\\.outputs\\.${output} \\}\\}$`,
        "m",
      ),
    );
    assert.match(filterBlock, new RegExp(`echo "${output}=true"`));
    assert.equal(filterOf(output), staticFilters[output]);
  }
  const job = checkJob("static-checks");
  assert.match(job, /^ {4}needs: changes$/m);
  const outputsOr = Object.keys(staticFilters)
    .map((output) => `needs\\.changes\\.outputs\\.${output} == 'true'`)
    .join(" \\|\\| ");
  assert.match(job, new RegExp(`^ {4}if: ${outputsOr}$`, "m"));
  assert.match(job, /^ {4}timeout-minutes: 15$/m);
  assert.match(job, /^ {4}permissions:\n {6}contents: read\n/m);
  assert.match(job, /^ {6}MISE_TASK_RUN_AUTO_INSTALL: "false"$/m);
  assert.match(job, /persist-credentials: false\n {10}fetch-depth: 0\n/);
  assert.doesNotMatch(job, /Merge origin\/main/);
  assert.match(
    job,
    /^ {10}install_args: node npm opa gator helm promtool opentofu$/m,
  );
  for (const run of installSteps) {
    assert.match(job, new RegExp(`^ {8}run: ${run}$`, "m"));
  }
  for (const { name, output, run } of staticCheckSteps) {
    assert.ok(
      job.includes(
        `      - name: ${name}\n        if: needs.changes.outputs.${output} == 'true'\n        run: ${run}\n`,
      ),
      `static-checks has no step ${name} under the ${output} output`,
    );
  }
  assert.doesNotMatch(job, /test-hooks/);
});

test("each static check filter matches the paths its tasks read and not a docs path", () => {
  const matches = {
    tools_static: [
      "tools/kore/src/config/validate.ts",
      "tools/harness/package.json",
      ".mise.toml",
      ".github/workflows/check.yml",
    ],
    hooks_static: [
      "skills/harness/SKILL.md",
      ".claude/hooks/workflow.test.mjs",
      ".codex/config.toml",
      ".github/workflows/full.yml",
      "tools/harness/src/cli/main.ts",
      ".mise.toml",
    ],
    policy_static: [
      "infra/policies/opa/bundles/v1/a.rego",
      "infra/charts/image-policy/policies/a.rego",
      "infra/charts/service-observability/values.yaml",
      "infra/observability/config/tests/platform.test.yaml",
      ".mise.toml",
      ".github/workflows/check.yml",
    ],
    tofu_static: ["infra/tofu/stacks/a/main.tf", ".github/workflows/check.yml"],
  };
  for (const [output, paths] of Object.entries(matches)) {
    const filter = new RegExp(filterOf(output));
    for (const path of paths) {
      assert.match(path, filter, `${output}: ${path}`);
    }
    assert.doesNotMatch("docs/a.md", filter, output);
  }
  const policy = new RegExp(filterOf("policy_static"));
  const tofu = new RegExp(filterOf("tofu_static"));
  assert.doesNotMatch("infra/tofu/stacks/a/main.tf", policy);
  assert.doesNotMatch("infra/policies/opa/a.rego", tofu);
});

test("the kore unit tests run in the PR check, and check waits for them, when a PR changes tools/kore, apps/, infra/, images/, templates/, docs/, .github/, the harness source, the root files or the mise tasks", () => {
  assert.match(
    check(),
    /^ {6}kore_unit: \$\{\{ steps\.filter\.outputs\.kore_unit \}\}$/m,
  );
  assert.match(
    check().slice(check().indexOf("- id: filter")),
    /echo "kore_unit=true"/,
  );
  assert.equal(
    filterOf("kore_unit"),
    "^(tools/kore/|apps/|infra/|tools/harness/src/|images/|templates/|docs/|\\.github/|README\\.md$|release-please-config\\.json$|\\.prettierignore$|\\.mise\\.toml$)",
  );
  const filter = new RegExp(filterOf("kore_unit"));
  for (const path of [
    "tools/kore/src/cli/commands.ts",
    "infra/catalog/components.yaml",
    "apps/reference/package.json",
    "images/backstage/Dockerfile",
    "templates/static-frontend/nginx.conf",
    "docs/a.md",
    ".github/scripts/build-release-images.sh",
    "README.md",
    "release-please-config.json",
    ".prettierignore",
  ]) {
    assert.match(path, filter, path);
  }
  assert.doesNotMatch("skills/handoff/SKILL.md", filter);
  for (const name of ["unit-kore-shard-1", "unit-kore-shard-2", "unit-kore"]) {
    const job = checkJob(name);
    assert.match(
      job,
      /^ {4}if: needs\.changes\.outputs\.kore_unit == 'true'$/m,
      `${name} has the if condition of the kore unit job it splits`,
    );
    assert.match(job, /^ {4}timeout-minutes: 15$/m, name);
    assert.match(job, /^ {4}permissions:\n {6}contents: read\n/m, name);
    assert.match(job, /^ {6}MISE_TASK_RUN_AUTO_INSTALL: "false"$/m, name);
    assert.match(job, /^ {6}KORE_TEST_WORKERS: "4"$/m, name);
    assert.doesNotMatch(job, /Merge origin\/main/, name);
    for (const run of installSteps) {
      assert.match(job, new RegExp(`^ {8}run: ${run}$`, "m"), name);
    }
  }
  for (const index of [1, 2]) {
    const job = checkJob(`unit-kore-shard-${index}`);
    assert.match(job, /^ {4}needs: changes$/m);
    assert.match(job, /persist-credentials: false\n {10}fetch-depth: 0\n/);
    assert.match(job, /^ {10}install_args: node npm age$/m);
    assert.match(job, /^ {8}run: mise run test-kore-shard$/m);
    assert.match(job, /uses: actions\/upload-artifact@/);
    assert.match(job, new RegExp(`^ {10}name: unit-kore-shard-${index}$`, "m"));
  }
  const merge = checkJob("unit-kore");
  assert.match(merge, /persist-credentials: false\n {10}fetch-depth: 0\n/);
  assert.match(
    merge,
    /^ {4}needs: \[changes, unit-kore-shard-1, unit-kore-shard-2\]$/m,
  );
  assert.match(merge, /uses: actions\/download-artifact@/);
  assert.match(merge, /^ {10}pattern: unit-kore-shard-\*$/m);
  assert.match(merge, /^ {8}run: mise run test-kore-merge$/m);
  assert.match(check(), checkNeeds);
});

const jobBlock = (text, name) =>
  text
    .split(/^ {2}(?=[\w-]+:\n)/m)
    .find((block) => block.startsWith(`${name}:\n`)) ?? "";

const filterScript = (text, job) => {
  const block = jobBlock(text, job);
  const body =
    block.split("      - id: filter\n")[1]?.split("        run: |\n")[1] ?? "";
  return body.split(/^      - /m)[0].replace(/^ {10}/gm, "");
};

const gitEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
);

function gitIn(cwd, ...args) {
  const result = spawnSync(
    "git",
    [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "user.name=kore-test",
      "-c",
      "user.email=kore-test@example.invalid",
      ...args,
    ],
    { cwd, env: gitEnvironment, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function changeOutputs(file, job, paths, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kore-workflow-filter-"));
  try {
    gitIn(dir, "init", "-q");
    writeFileSync(join(dir, "base.txt"), "base\n");
    gitIn(dir, "add", "-A");
    gitIn(dir, "commit", "-q", "-m", "base");
    const base = gitIn(dir, "rev-parse", "HEAD");
    for (const path of paths) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), "changed\n");
    }
    if (paths.length > 0) {
      gitIn(dir, "add", "-A");
      gitIn(dir, "commit", "-q", "-m", "change");
    }
    const head = gitIn(dir, "rev-parse", "HEAD");
    const output = join(dir, "github-output");
    writeFileSync(output, "");
    const run = spawnSync(
      "bash",
      [
        "--noprofile",
        "--norc",
        "-eo",
        "pipefail",
        "-c",
        filterScript(readFileSync(join(workflows, file), "utf8"), job),
      ],
      {
        cwd: dir,
        env: {
          ...gitEnvironment,
          EVENT_NAME: "pull_request",
          RANGE: "true",
          HEAD_REPO: "corekraft/kore",
          REPOSITORY: "corekraft/kore",
          HEAD_REF: "",
          BASE_SHA: base,
          HEAD_SHA: head,
          GITHUB_OUTPUT: output,
          ...env,
        },
        encoding: "utf8",
      },
    );
    assert.equal(run.status, 0, run.stderr);
    return Object.fromEntries(
      readFileSync(output, "utf8")
        .trim()
        .split("\n")
        .map((line) => {
          const [key, value] = line.split("=");
          return [key, value === "true"];
        }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const checkOutputs = (on = []) =>
  Object.fromEntries(
    [
      "flag_service",
      "barrel_rule",
      "validate_catalogs",
      "undercurrent",
      "tools_static",
      "hooks_static",
      "policy_static",
      "tofu_static",
      "kore_unit",
      "base_image_node_version",
      "release_images",
      "secrets_api_image",
    ].map((name) => [name, on.includes(name)]),
  );

const checkChanges = (paths, env = {}) =>
  changeOutputs("check.yml", "changes", paths, env);
const integrationChanges = (paths) =>
  changeOutputs("integration.yml", "changes", paths);

test("the base image Node version job runs when a base image Dockerfile, the version catalog or check.yml changes, and not otherwise", () => {
  for (const path of [
    "images/backstage/Dockerfile",
    "images/kore-backup/Dockerfile",
    "infra/catalog/versions.yaml",
    ".github/workflows/check.yml",
  ]) {
    assert.equal(
      checkChanges([path]).base_image_node_version,
      true,
      `${path} starts the base image Node version job`,
    );
  }
  assert.equal(
    checkChanges(["images/backstage/README.md"]).base_image_node_version,
    false,
    "a README beside a base image does not start the base image Node version job",
  );
  assert.match(
    checkJob("base-image-node-version"),
    /^ {4}if: needs\.changes\.outputs\.base_image_node_version == 'true'$/m,
  );
});

test("a docs-only pull request skips flag-service, undercurrent and validate-catalogs, and still runs the unit tier", () => {
  assert.deepEqual(
    checkChanges([
      "docs/an-example.md",
      "docs/images/diagram.png",
      "README.md",
    ]),
    checkOutputs(["barrel_rule", "tools_static", "kore_unit"]),
  );
});

test("a docs-only pull request starts neither integration tier, even for a file named like a tier path", () => {
  for (const paths of [["docs/package-lock.json"], ["docs/an-example.md"]]) {
    assert.deepEqual(
      integrationChanges(paths),
      { harness: false, kore: false },
      paths.join(", "),
    );
  }
});

test("a pull request with no changed file is not docs-only, so no unit job is forced", () => {
  assert.deepEqual(checkChanges([]), checkOutputs());
});

test("a Markdown file outside the docs paths is not docs-only, so the path filters decide the unit jobs", () => {
  const expected = {
    "skills/handoff/SKILL.md": checkOutputs(["hooks_static"]),
    "tools/kore/README.md": checkOutputs(["tools_static", "kore_unit"]),
    "AGENTS.md": checkOutputs(),
    "infra/plans/an-example.md": checkOutputs([
      "validate_catalogs",
      "kore_unit",
    ]),
  };
  for (const [path, outputs] of Object.entries(expected)) {
    assert.deepEqual(checkChanges([path]), outputs, path);
  }
});

test("a Markdown file under infra/ is not docs-only, so the validation and kore unit jobs run on its path", () => {
  assert.deepEqual(
    checkChanges(["infra/catalog/compatibility.md"]),
    checkOutputs(["validate_catalogs", "kore_unit"]),
  );
});

test("a Markdown file under .codex/ is not docs-only, so the hook checks run on its path", () => {
  assert.deepEqual(
    checkChanges([".codex/an-example.md"]),
    checkOutputs(["hooks_static"]),
  );
});

test("a Markdown file under tools/ still starts the tier of its package, so it is not docs-only for the integration run", () => {
  assert.deepEqual(integrationChanges(["tools/harness/index.md"]), {
    harness: true,
    kore: false,
  });
  assert.deepEqual(integrationChanges(["tools/kore/README.md"]), {
    harness: false,
    kore: true,
  });
});

test("a pull request that mixes a document with a tools source file is not docs-only", () => {
  assert.deepEqual(
    checkChanges(["docs/an-example.md", "tools/kore/src/an-example.ts"]),
    checkOutputs([
      "barrel_rule",
      "validate_catalogs",
      "tools_static",
      "kore_unit",
      "release_images",
    ]),
  );
});

test("the kore unit jobs run for each path the kore unit filter names alone", () => {
  for (const path of [
    "images/backstage/Dockerfile",
    "templates/static-frontend/nginx.conf",
    "docs/an-example.md",
    ".github/scripts/build-release-images.sh",
    "README.md",
    "release-please-config.json",
    ".prettierignore",
  ]) {
    assert.equal(checkChanges([path]).kore_unit, true, path);
  }
});

test("the kore unit jobs run for a pull request that changes docs and skills, and not for skills alone", () => {
  assert.equal(
    checkChanges(["docs/an-example.md", "skills/handoff/SKILL.md"]).kore_unit,
    true,
  );
  assert.equal(checkChanges(["skills/handoff/SKILL.md"]).kore_unit, false);
});

const releaseImageInputs = [
  "apps/reference/package.json",
  "templates/static-frontend/nginx.conf",
  "templates/kotlin-bff/build.gradle.kts",
  "images/backstage/Dockerfile",
  "images/kore-backup/Dockerfile",
  "images/keycloak/Dockerfile",
  "images/canary-prober/Dockerfile",
  "tools/kore/package.json",
  "tools/kore/package-lock.json",
  "tools/kore/tsconfig.json",
  "tools/kore/src/config/backstage-dockerfile.ts",
  "tools/kore/integration/images/canary.ts",
  ".github/scripts/build-release-images.sh",
];
const fromThisRepository = {
  HEAD_REPO: "corekraft/kore",
  REPOSITORY: "corekraft/kore",
};
const fromAFork = { HEAD_REPO: "someone/kore", REPOSITORY: "corekraft/kore" };
const releaseBranch = "release-please--branches--main";

test("a same-repository pull request that changes a path the release images are built from starts the release images build, and a fork pull request does not", () => {
  for (const path of releaseImageInputs) {
    assert.equal(
      checkChanges([path], fromThisRepository).release_images,
      true,
      path,
    );
    assert.equal(
      checkChanges([path], fromAFork).release_images,
      false,
      `a fork: ${path}`,
    );
  }
});

test("a release pull request and a dispatch of check on the release branch start the release images build", () => {
  assert.equal(
    checkChanges([], { HEAD_REF: releaseBranch }).release_images,
    true,
  );
  assert.equal(
    checkChanges([], {
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: releaseBranch,
    }).release_images,
    true,
  );
});

test("a spec file below tools/kore/src or tools/kore/integration, and a change under apps/secrets-api, does not start the release images build", () => {
  for (const path of [
    "tools/kore/src/config/backstage-dockerfile.spec.ts",
    "tools/kore/integration/images/canary.spec.ts",
    "apps/secrets-api/src/index.ts",
  ]) {
    assert.equal(
      checkChanges([path], fromThisRepository).release_images,
      false,
      path,
    );
  }
});

test("the secrets API image build starts for each path its image is built from, and for a change to check.yml", () => {
  for (const path of [
    "apps/secrets-api/src/index.ts",
    "apps/secrets-api/Dockerfile",
    "tools/kore/src/security/token.ts",
    "tools/kore/package.json",
    "tools/kore/package-lock.json",
    ".github/workflows/check.yml",
  ]) {
    assert.equal(checkChanges([path]).secrets_api_image, true, path);
  }
});

test("the secrets API image build does not start for a docs change, nor for another kore source file", () => {
  for (const path of [
    "docs/an-example.md",
    "tools/kore/src/config/backstage-dockerfile.ts",
  ]) {
    assert.equal(checkChanges([path]).secrets_api_image, false, path);
  }
});

test("the secrets API image build starts on a run with no range, as the other outputs do", () => {
  assert.equal(checkChanges([], { RANGE: "false" }).secrets_api_image, true);
});

test("the secrets API image build job runs only when its output is true, builds the image with one docker build and a read-only token, and check waits for it", () => {
  assert.match(
    check(),
    /^ {6}secrets_api_image: \$\{\{ steps\.filter\.outputs\.secrets_api_image \}\}$/m,
  );
  assert.equal(
    filterOf("secrets_api_image"),
    "^(apps/secrets-api/|tools/kore/src/security/|tools/kore/package(-lock)?\\.json$|\\.github/workflows/check\\.yml$)",
  );
  const job = checkJob("secrets-api-image-build");
  assert.notEqual(job, "", "check.yml has no job secrets-api-image-build");
  assert.match(job, /^ {4}needs: changes$/m);
  assert.match(
    job,
    /^ {4}if: needs\.changes\.outputs\.secrets_api_image == 'true'$/m,
  );
  assert.match(job, /^ {4}runs-on: ubuntu-latest$/m);
  assert.match(job, /^ {4}timeout-minutes: 10$/m);
  assert.match(job, /^ {4}permissions:\n {6}contents: read\n/m);
  assert.match(job, /persist-credentials: false/);
  assert.deepEqual(
    [...job.matchAll(/^ {8}run: ([^|].*)$/gm)].map((m) => m[1]),
    [
      "docker build --file apps/secrets-api/Dockerfile --tag kore-check/secrets-api:check .",
    ],
  );
  assert.doesNotMatch(job, /secrets\.|docker login|docker push|cosign|crane/);
  assert.match(check(), checkNeeds);
});

test("the harness integration tier runs when a PR changes a script under .github/scripts", () => {
  assert.deepEqual(
    integrationChanges([".github/scripts/build-release-images.sh"]),
    { harness: true, kore: false },
  );
});

test("the knowledge-base job runs kb-check on every pull request with its own read scopes, a token in one step, and no filter, and check waits for it", () => {
  const job = checkJob("knowledge-base");
  assert.notEqual(job, "", "check.yml has no job knowledge-base");
  assert.doesNotMatch(job, /^ {4}if:/m);
  assert.doesNotMatch(job, /^ {4}needs:/m);
  assert.doesNotMatch(check(), /steps\.filter\.outputs\.kb/);
  assert.doesNotMatch(checkJob("changes"), /^ {6}kb\w*:/m);
  assert.doesNotMatch(
    check().slice(check().indexOf("- id: filter")),
    /\bkb(_\w+)?=/,
  );
  assert.match(job, /^ {4}timeout-minutes: 15$/m);
  assert.match(job, /^ {6}MISE_TASK_RUN_AUTO_INSTALL: "false"$/m);
  assert.match(
    job,
    /^ {4}permissions:\n {6}contents: read\n {6}issues: read\n {6}pull-requests: read\n {4}env:\n/m,
  );
  assert.match(check(), /^permissions:\n {2}contents: read\n\njobs:\n/m);
  assert.match(job, /persist-credentials: false\n {10}fetch-depth: 0\n/);
  assert.match(job, /^ {10}install_args: node npm$/m);
  assert.deepEqual(
    job.match(/^ {6}- uses: .+$/gm),
    checkJob("barrel-rule").match(/^ {6}- uses: .+$/gm),
  );
  const runs = [...job.matchAll(/^ {8}run: ([^|].*)$/gm)].map((m) => m[1]);
  assert.deepEqual(runs, installSteps);
  assert.match(job, /output="\$\(mise run kb-check -- --strict 2>&1\)"/);
  assert.equal(check().match(/GH_TOKEN/g)?.length, 1);
  const step =
    job
      .split("      - name: Knowledge base\n")[1]
      ?.split("\n      - name:")[0] ?? "";
  assert.match(
    step,
    /^ {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {8}run: \|\n/,
  );
  assert.match(check(), checkNeeds);
});

const kbStep = () => {
  const step =
    checkJob("knowledge-base")
      .split("      - name: Knowledge base\n")[1]
      ?.split("\n      - name:")[0] ?? "";
  const body = step.split("        run: |\n")[1] ?? "";
  return body.replace(/^ {10}/gm, "");
};

const runKbStep = ({ first, rest = first }) => {
  const dir = mkdtempSync(join(tmpdir(), "kore-kb-check-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const calls = join(dir, "calls.log");
    const summary = join(dir, "summary.md");
    writeFileSync(
      join(bin, "mise"),
      [
        "#!/usr/bin/env bash",
        'printf \'%s\\n\' "$*" >> "$CALLS"',
        'if [ "$(wc -l < "$CALLS")" -eq 1 ]; then',
        "  printf '%s\\n' \"$FAKE_FIRST_OUTPUT\"",
        '  exit "$FAKE_FIRST_CODE"',
        "fi",
        "printf '%s\\n' \"$FAKE_REST_OUTPUT\"",
        'exit "$FAKE_REST_CODE"',
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const script = join(dir, "step.sh");
    writeFileSync(script, kbStep());
    const run = spawnSync("bash", ["-e", script], {
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        CALLS: calls,
        GITHUB_STEP_SUMMARY: summary,
        KB_RETRY_DELAYS: "0 0 0",
        FAKE_FIRST_OUTPUT: first.output,
        FAKE_FIRST_CODE: String(first.code),
        FAKE_REST_OUTPUT: rest.output,
        FAKE_REST_CODE: String(rest.code),
      },
    });
    return {
      status: run.status,
      stdout: run.stdout,
      runs: existsSync(calls)
        ? readFileSync(calls, "utf8").trim().split("\n").length
        : 0,
      called: existsSync(calls)
        ? readFileSync(calls, "utf8").trim().split("\n")[0]
        : "",
      summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const unreadable = (reason) =>
  `capability status could not read its evidence: gh api graphql for the capability items was refused: ${reason}. A rate limit or query limit clears on its own, so wait and rerun. For any other message, check gh auth status, then rerun.`;
const localFinding =
  "docs/a.md:3: link target docs/b.md does not exist; point the link at an existing file or remove it";
const rateLimited = (...lines) => ({
  code: 1,
  output: [
    ...lines,
    `kb-check: ${lines.length} ${lines.length === 1 ? "finding" : "findings"}`,
  ].join("\n"),
});
const limitReasons = [
  "API rate limit exceeded",
  "gh: API rate limit exceeded for user ID 1",
  "HTTP 403: You have exceeded a secondary rate limit",
  "HTTP 429: Too Many Requests",
];

test("the Knowledge base step runs kb-check once on a clean tree and prints no notice", () => {
  const passed = runKbStep({ first: { code: 0, output: "kb-check: clean" } });
  assert.equal(passed.status, 0);
  assert.equal(passed.runs, 1);
  assert.equal(passed.called, "run kb-check -- --strict");
  assert.doesNotMatch(passed.stdout, /::notice::/);
  assert.equal(passed.summary, "");
});

test("the Knowledge base step skips only the GitHub issue read on a rate limit, after retries, with one notice and a summary line that names the skipped part", () => {
  for (const reason of limitReasons) {
    const limited = runKbStep({ first: rateLimited(unreadable(reason)) });
    assert.equal(limited.status, 0, reason);
    assert.equal(limited.runs, 4, `${reason}: the first run and three retries`);
    assert.equal(limited.stdout.match(/^::notice::.+$/gm)?.length, 1, reason);
    assert.match(limited.stdout, /GitHub rate limit/, reason);
    assert.match(limited.summary, /capability status/, reason);
    assert.match(limited.summary, /skipped/, reason);
  }
});

test("the Knowledge base step passes without a notice when a retry reads GitHub", () => {
  const recovered = runKbStep({
    first: rateLimited(unreadable(limitReasons[0])),
    rest: { code: 0, output: "kb-check: clean" },
  });
  assert.equal(recovered.status, 0);
  assert.equal(recovered.runs, 2);
  assert.doesNotMatch(recovered.stdout, /::notice::/);
  assert.equal(recovered.summary, "");
});

test("the Knowledge base step fails on a local finding, even when GitHub is rate-limited, and never retries or skips it", () => {
  for (const lines of [
    [localFinding],
    [localFinding, unreadable(limitReasons[0])],
  ]) {
    const failed = runKbStep({ first: rateLimited(...lines) });
    assert.equal(failed.status, 1, lines.join("|"));
    assert.equal(failed.runs, 1, lines.join("|"));
    assert.doesNotMatch(failed.stdout, /::notice::/);
    assert.equal(failed.summary, "");
    assert.ok(failed.stdout.includes(localFinding));
  }
  const audit = runKbStep({
    first: {
      code: 1,
      output: `${unreadable(limitReasons[0])}\nkb-check: 1 finding\nkb-check: skill audit failed`,
    },
  });
  assert.equal(audit.status, 1);
  assert.equal(audit.runs, 1);
  assert.doesNotMatch(audit.stdout, /::notice::/);
});

test("the Knowledge base step keeps the exit code of a GitHub failure that is not a rate-limit answer", () => {
  for (const output of [
    unreadable("Resource not accessible by integration (HTTP 403)"),
    unreadable("Bad credentials (HTTP 401)"),
    "capability status could not read its evidence: gh api graphql for the capability items failed: HTTP 502. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.",
    "docs/a.md: the text rate limit is only a word here.",
  ]) {
    const failed = runKbStep({ first: rateLimited(output) });
    assert.equal(failed.status, 1, output);
    assert.equal(failed.runs, 1, output);
    assert.doesNotMatch(failed.stdout, /::notice::/, output);
    assert.equal(failed.summary, "", output);
  }
});

test("the kore integration job runs in the PR integration run when a PR changes any package-lock.json, a path under apps/ or a path under infra/", () => {
  const match = integration().match(/kore_paths='([^']+)'/);
  assert.ok(match, "integration.yml has no kore_paths path filter");
  const filter = new RegExp(match[1]);
  for (const path of [
    "apps/undercurrent/package-lock.json",
    "apps/flagger/package-lock.json",
    "package-lock.json",
    "tools/harness/package-lock.json",
    "tools/kore/package-lock.json",
    "apps/undercurrent/README.md",
    "apps/flagger/build.gradle.kts",
    "infra/services/package.json",
  ]) {
    assert.match(path, filter, path);
  }
  for (const path of [
    "docs/README.md",
    "tools/harness/README.md",
    "docs/not-a-package-lock.json",
    "docs/package-lock.json.md",
  ]) {
    assert.doesNotMatch(path, filter, path);
  }
});

test("mise installs only the tools the checks need", () => {
  const text = check();
  assert.match(
    text,
    /install_args: node npm opa gator helm promtool opentofu ast-grep age$/m,
  );
  assert.match(
    text,
    /install_args: trufflehog osv-scanner semgrep actionlint zizmor hadolint ast-grep node npm$/m,
  );
});

test("the workflows never call a model", () => {
  for (const text of [check(), full()]) {
    assert.doesNotMatch(
      text.replaceAll(/\\?\.claude\//g, ""),
      /\bclaude\b|eval-harness|ANTHROPIC/i,
    );
  }
});

test("mise tasks cannot install tools beyond the ones each job installed", () => {
  for (const [text, count] of [
    [check(), 14],
    [full(), 8],
  ]) {
    const jobs = text
      .split(/^ {2}(?=[\w-]+:\n)/m)
      .filter((job) => job.includes("jdx/mise-action@"));
    assert.equal(jobs.length, count);
    for (const job of jobs) {
      assert.match(
        job,
        /^ {4}env:\n(?: {6}.+\n)*? {6}MISE_TASK_RUN_AUTO_INSTALL: "false"\n/m,
      );
    }
  }
});

test("checkout fetches full history, so kb-check's stale-document dates are real", () => {
  assert.match(check(), /^\s+fetch-depth: 0\s*$/m);
  assert.match(full(), /^\s+fetch-depth: 0\s*$/m);
});

const cutStep = "Cut the clone back to the depth integration.yml checks out";
const stepNames = (job) =>
  [...job.matchAll(/^      - name: (.+)$/gm)].map((match) => match[1]);
const stepRun = (job, name) => {
  const start = job.indexOf(`      - name: ${name}\n`);
  assert.notEqual(start, -1, `the job has a step named ${name}`);
  const step = job.slice(start).split(/^      - /m)[1];
  return step.split("        run: |\n")[1].replace(/^ {10}/gm, "");
};
const commitFile = (dir, file, text, message) => {
  writeFileSync(join(dir, file), text);
  gitIn(dir, "add", "-A");
  gitIn(dir, "commit", "-q", "-m", message);
  return gitIn(dir, "rev-parse", "HEAD");
};

test("the unit-kore shard and merge jobs, the unit-harness jobs and flag-service of full.yml cut their clone back right after the merge, and static-checks keeps its full history", () => {
  for (const name of [
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "unit-harness-shard-1",
    "unit-harness-shard-2",
    "unit-harness-merge",
    "flag-service",
  ]) {
    const names = stepNames(fullJob(name));
    const merge = names.indexOf("Merge origin/main into the branch");
    assert.notEqual(merge, -1, `${name} has the merge step`);
    assert.equal(
      names[merge + 1],
      cutStep,
      `${name} has no cut step right after its merge. Add a step named "${cutStep}" after the merge step, so its tests see the clone integration.yml checks out`,
    );
  }
  const staticChecks = stepNames(fullJob("static-checks"));
  assert.ok(
    !staticChecks.includes(cutStep),
    "static-checks keeps its full history for kb-check, so it has no cut step",
  );
  assert.match(fullJob("static-checks"), /^ {10}fetch-depth: 0$/m);
});

test("each unit-harness shard job runs its own shard, budget-checks it, and keeps its report and blobs for the merge job", () => {
  for (const index of [1, 2]) {
    const job = fullJob(`unit-harness-shard-${index}`);
    assert.match(job, /^ {4}needs: \[pin-main\]$/m);
    assert.match(job, new RegExp(`^ {6}KORE_UNIT_SHARD: "${index}/2"$`, "m"));
    assert.match(
      job,
      new RegExp(
        `^ {6}KORE_UNIT_REPORT: test-results/unit-${index}.json$`,
        "m",
      ),
    );
    assert.match(job, /^ {8}run: mise run harness-test-shard$/m);
    assert.match(job, /uses: actions\/upload-artifact@/);
    assert.match(
      job,
      new RegExp(`^ {10}name: unit-harness-shard-${index}$`, "m"),
    );
    assert.match(job, /^ {12}tools\/harness\/test-results\/blob\/$/m);
    const upload = job
      .split(/^      - /m)
      .find((step) => step.includes("uses: actions/upload-artifact@"));
    assert.match(
      upload ?? "",
      /^ {10}overwrite: true$/m,
      `unit-harness-shard-${index} sets overwrite: true on its upload step, so a rerun of the failed job can replace the artifact`,
    );
  }
});

test("each unit-kore shard job runs its own shard, budget-checks it, and keeps its report and blobs for the merge job", () => {
  for (const index of [1, 2]) {
    const job = fullJob(`unit-kore-shard-${index}`);
    assert.match(job, /^ {4}needs: \[pin-main\]$/m);
    assert.match(job, new RegExp(`^ {6}KORE_UNIT_SHARD: "${index}/2"$`, "m"));
    assert.match(
      job,
      new RegExp(`^ {6}KORE_UNIT_REPORT: test-results/unit-${index}.json$`, "m"),
    );
    assert.match(job, /^ {8}run: mise run test-kore-shard$/m);
    assert.match(job, /uses: actions\/upload-artifact@/);
    assert.match(job, new RegExp(`^ {10}name: unit-kore-shard-${index}$`, "m"));
    assert.match(job, new RegExp(`^ {12}tools/kore/test-results/unit-${index}.json$`, "m"));
    assert.match(job, /^ {12}tools\/kore\/test-results\/blob\/$/m);
    const upload = job
      .split(/^      - /m)
      .find((step) => step.includes("uses: actions/upload-artifact@"));
    assert.match(
      upload ?? "",
      /^ {10}overwrite: true$/m,
      `unit-kore-shard-${index} sets overwrite: true on its upload step, so a rerun of the failed job can replace the artifact`,
    );
  }
});

test("the unit-kore merge job runs after both kore shards even when one fails, downloads their results, checks them with the main commit it tested, then merges the coverage", () => {
  const job = fullJob("unit-kore");
  assert.match(
    job,
    /^ {4}needs: \[pin-main, unit-kore-shard-1, unit-kore-shard-2\]$/m,
  );
  assert.match(job, /^ {4}if: always\(\)$/m);
  assert.match(job, /uses: actions\/download-artifact@/);
  assert.match(job, /^ {10}pattern: unit-kore-shard-\*$/m);
  assert.match(job, /^ {10}UNIT_SHARD_JOBS: \$\{\{ toJSON\(needs\) \}\}$/m);
  assert.match(
    job,
    /^ {10}UNIT_SHARD_MAIN: \$\{\{ steps\.main\.outputs\.commit \}\}$/m,
  );
  assert.match(job, /^ {8}run: mise run test-kore-jobs$/m);
  assert.match(job, /^ {8}run: mise run test-kore-merge$/m);
});

test("the merge job runs after both shards even when one fails, downloads their results, and checks them with the main commit it tested", () => {
  const job = fullJob("unit-harness-merge");
  assert.match(
    job,
    /^ {4}needs: \[pin-main, unit-harness-shard-1, unit-harness-shard-2\]$/m,
  );
  assert.match(job, /^ {4}if: always\(\)$/m);
  assert.match(job, /uses: actions\/download-artifact@/);
  assert.match(job, /^ {10}pattern: unit-harness-shard-\*$/m);
  assert.match(job, /^ {10}UNIT_SHARD_JOBS: \$\{\{ toJSON\(needs\) \}\}$/m);
  assert.match(
    job,
    /^ {10}UNIT_SHARD_MAIN: \$\{\{ steps\.main\.outputs\.commit \}\}$/m,
  );
  assert.match(job, /^ {8}run: mise run harness-test-merge$/m);
});

test("each unit-kore and unit-harness job records the main commit it tests before it merges, and each shard passes its commit on", () => {
  for (const name of [
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "unit-harness-shard-1",
    "unit-harness-shard-2",
    "unit-harness-merge",
  ]) {
    const job = fullJob(name);
    const record = job.indexOf(
      "      - name: Record the main commit this job tests\n",
    );
    const merge = job.indexOf(mergeStep);
    assert.ok(record >= 0, `${name} has the record step`);
    assert.ok(
      record < merge,
      `${name} records its main commit before it merges`,
    );
    assert.match(job, /^        id: main$/m, name);
  }
  for (const index of [1, 2]) {
    assert.match(
      fullJob(`unit-harness-shard-${index}`),
      /^ {6}main-commit: \$\{\{ steps\.main\.outputs\.commit \}\}$/m,
    );
    assert.match(
      fullJob(`unit-kore-shard-${index}`),
      /^ {6}main-commit: \$\{\{ steps\.main\.outputs\.commit \}\}$/m,
    );
  }
});

test("full needs the pin-main job, the two unit-kore and two unit-harness shard jobs and their merge jobs, and fails a job that was skipped as well as one that failed", () => {
  const needs = fullJob("full").match(/^ {4}needs:\n((?: {6}- [\w-]+\n)+)/m);
  assert.deepEqual(
    [...(needs?.[1] ?? "").matchAll(/- ([\w-]+)/g)].map((match) => match[1]),
    [
      "pin-main",
      "unit-kore-shard-1",
      "unit-kore-shard-2",
      "unit-kore",
      "unit-harness-shard-1",
      "unit-harness-shard-2",
      "unit-harness-merge",
      "static-checks",
      "flag-service",
    ],
  );
  assert.match(full(), /select\(\.value\.result != "success"\)/);
});

const cutFixture = (run) => {
  const dir = mkdtempSync(join(tmpdir(), "kore-workflow-cut-"));
  try {
    const remote = join(dir, "remote");
    const work = join(dir, "work");
    mkdirSync(remote);
    gitIn(remote, "init", "-q", "-b", "main");
    const base = commitFile(remote, "base.txt", "base\n", "base");
    gitIn(remote, "checkout", "-q", "-b", "feature");
    commitFile(remote, "feature.txt", "feature\n", "feature");
    gitIn(remote, "checkout", "-q", "main");
    commitFile(remote, "main.txt", "main\n", "main moves");
    gitIn(dir, "clone", "-q", remote, work);
    gitIn(work, "checkout", "-q", "-B", "feature", "origin/feature");
    return run({ remote, work, base });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const runStepScript = (work, script, env = {}) =>
  spawnSync("bash", ["-eo", "pipefail", "-c", script], {
    cwd: work,
    env: { ...gitEnvironment, ...env },
    encoding: "utf8",
  });

test("in each of the seven cutting jobs, after the merge the clone shows one commit and misses the commits before it, as the integration clone does", () => {
  for (const name of [
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "unit-harness-shard-1",
    "unit-harness-shard-2",
    "unit-harness-merge",
    "flag-service",
  ]) {
    cutFixture(({ remote, work, base }) => {
      const job = fullJob(name);
      const pinned = pinnedMergeJobs.includes(name)
        ? { MAIN: gitIn(work, "rev-parse", "origin/main") }
        : {};
      for (const script of [
        stepRun(job, "Merge origin/main into the branch"),
        stepRun(job, cutStep),
      ]) {
        const result = runStepScript(work, script, pinned);
        assert.equal(result.status, 0, `${name}: ${result.stderr}`);
      }

      assert.equal(
        gitIn(work, "rev-parse", "--is-shallow-repository"),
        "true",
        name,
      );
      assert.equal(gitIn(work, "rev-list", "--count", "HEAD"), "1", name);
      assert.equal(
        gitIn(work, "config", "--get", "remote.origin.url"),
        remote,
        name,
      );
      assert.ok(existsSync(join(work, "feature.txt")), name);
      assert.ok(existsSync(join(work, "main.txt")), name);
      for (const args of [
        ["cat-file", "-e", base],
        ["merge-base", "--is-ancestor", base, "HEAD"],
      ]) {
        const probe = spawnSync("git", args, {
          cwd: work,
          env: gitEnvironment,
        });
        assert.notEqual(
          probe.status,
          0,
          `${name}: git ${args.join(" ")} finds no commit`,
        );
      }
    });
  }
});

test("a detached run stops the cut with the dispatch command, and leaves its clone alone", () => {
  cutFixture(({ work }) => {
    gitIn(work, "checkout", "-q", "--detach");
    const result = runStepScript(work, stepRun(fullJob("unit-kore"), cutStep));
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /gh workflow run full\.yml --ref <branch>/);
    assert.equal(gitIn(work, "rev-list", "--count", "HEAD"), "2");
  });
});

const release = () => readFileSync(join(workflows, "release.yaml"), "utf8");
const subject =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/";

const jobText = (name) => {
  const text = release();
  const body = text.slice(text.indexOf("\njobs:\n") + 1);
  const match = body.match(
    new RegExp(
      `^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[\\w-]+:\\n|(?![\\s\\S]))`,
      "m",
    ),
  );
  assert.ok(match, `job ${name} exists`);
  return match[1] ?? "";
};

test("the release workflow runs on main pushes, version tags, dispatch, and its schedule, and on no pull request", () => {
  assert.doesNotMatch(release(), /pull_request|workflow_run/);
});

test("release-please is pinned, reads its config files, and tags vX.Y.Z", () => {
  const job = jobText("release-please");
  assert.match(job, /uses: googleapis\/release-please-action@[0-9a-f]{40}$/m);
  assert.match(job, /config-file: release-please-config\.json/);
  assert.match(job, /manifest-file: \.release-please-manifest\.json/);
  assert.match(job, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(
    job,
    /release_created: \$\{\{ steps\.\w+\.outputs\.release_created \}\}/,
  );
  assert.match(job, /tag_name: \$\{\{ steps\.\w+\.outputs\.tag_name \}\}/);
  const config = JSON.parse(
    readFileSync(join(root, "release-please-config.json"), "utf8"),
  );
  assert.equal(config["include-component-in-tag"], false);
  assert.equal(config["include-v-in-tag"], true);
  assert.equal(config["release-type"], "simple");
  assert.deepEqual(Object.keys(config.packages), ["."]);
  assert.equal(config.packages["."]["initial-version"], "0.1.0");
  const manifest = JSON.parse(
    readFileSync(join(root, ".release-please-manifest.json"), "utf8"),
  );
  assert.deepEqual(Object.keys(manifest), ["."]);
  assert.match(manifest["."], /^\d+\.\d+\.\d+$/);
});

test("release-please and the tag dispatch hold only their own write scopes", () => {
  const text = release();
  assert.match(text, /^permissions:\n {2}contents: read\n/m);
  assert.doesNotMatch(text.slice(0, text.indexOf("jobs:")), /: write/);
  const rp = jobText("release-please");
  assert.match(rp, /^ {6}contents: write$/m);
  assert.match(rp, /^ {6}pull-requests: write$/m);
  assert.doesNotMatch(rp, /id-token|packages:|actions:/);
  const dispatch = jobText("dispatch");
  assert.match(dispatch, /^ {6}actions: write$/m);
  assert.doesNotMatch(dispatch, /id-token|packages:|contents: write/);
  const sign = jobText("release");
  assert.match(sign, /^ {6}id-token: write$/m);
  assert.match(sign, /^ {6}packages: write$/m);
  assert.doesNotMatch(sign, /contents: write|pull-requests|actions: write/);
});

test("a created release re-runs this workflow at its tag, so the signing identity is the tag", () => {
  const job = jobText("dispatch");
  assert.match(job, /needs: release-please/);
  assert.match(
    job,
    /if: \$\{\{ !cancelled\(\) && needs\.release-please\.outputs\.release_created == 'true' \}\}/,
  );
  assert.match(job, /gh workflow run release\.yaml --ref "refs\/tags\/\$TAG"/);
  assert.match(
    job,
    /TAG: \$\{\{ needs\.release-please\.outputs\.tag_name \}\}/,
  );
  assert.doesNotMatch(job, /\$\{\{[^}]*\}\}[^\n]*gh workflow run/);
});

test("signing runs only for a tag ref, never for main or a branch dispatch", () => {
  const job = jobText("release");
  assert.match(job, /^ {4}if: github\.ref_type == 'tag'$/m);
  assert.doesNotMatch(job, /needs:/);
});

test("the release workflow grants write scopes to jobs only, never the workflow", () => {
  const text = release();
  assert.doesNotMatch(text.slice(0, text.indexOf("jobs:")), /: write/);
});

test("the release workflow signs and verifies by digest with an exact identity", () => {
  const text = release();
  assert.match(text, /cosign sign --yes "\$\{?IMAGE\}?@\$\{?DIGEST\}?"/);
  assert.doesNotMatch(text, /cosign sign[^\n]*:\$\{?\w*TAG/);
  assert.match(
    text,
    /cosign verify \\\n\s+--certificate-identity "\$IDENTITY"/,
  );
  assert.match(text, /--certificate-oidc-issuer "\$ISSUER"/);
  assert.match(
    text,
    /^ {6}ISSUER: https:\/\/token\.actions\.githubusercontent\.com$/m,
  );
  assert.doesNotMatch(text, /-regexp/);
  assert.doesNotMatch(text, /--insecure-ignore-tlog|--key\b/);
  assert.ok(
    text.includes(`IDENTITY: ${subject}\${{ github.ref_name }}`),
    "identity is this workflow on the pushed tag",
  );
});

test("the release workflow names the registry once and emits an image lock", () => {
  const text = release();
  assert.equal(text.match(/ghcr\.io\/corekraft\/kore\/reference/g)?.length, 1);
  assert.match(text, /apps\/reference/);
  assert.match(text, /version: 1|"version":\s*1|version:1/);
  assert.match(text, /authorizedSigners/);
  assert.match(text, /upload-artifact@[0-9a-f]{40}$/m);
  assert.doesNotMatch(text, /secrets\.(?!GITHUB_TOKEN)/);
});

test("the release workflow checks out without credentials and installs only the signing tools", () => {
  for (const name of ["release", "mirror"]) {
    const job = jobText(name);
    assert.match(
      job,
      /^ {10}persist-credentials: false$/m,
      `${name} checks out without credentials`,
    );
    assert.match(
      job,
      /^ {10}cache: false$/m,
      `${name} turns off the mise cache`,
    );
  }
  assert.match(jobText("release"), /install_args: cosign$/m);
  assert.match(jobText("mirror"), /install_args: cosign crane$/m);
  assert.match(
    jobText("release-gate"),
    /^ {10}persist-credentials: false$/m,
  );
});

test("platform image mirroring is a separate tag-only job with the minimal signing permissions", () => {
  const job = jobText("mirror");
  assert.match(job, /^ {4}if: github\.ref_type == 'tag'$/m);
  assert.doesNotMatch(job, /needs:/);
  assert.match(job, /^ {6}contents: read$/m);
  assert.match(job, /^ {6}packages: write$/m);
  assert.match(job, /^ {6}id-token: write$/m);
  assert.doesNotMatch(
    job,
    /contents: write|pull-requests|actions: write|issues:/,
  );
  assert.match(job, /MISE_TASK_RUN_AUTO_INSTALL: "false"/);
  assert.match(
    job,
    /^ {6}ISSUER: https:\/\/token\.actions\.githubusercontent\.com$/m,
  );
  assert.ok(
    job.includes(`IDENTITY: ${subject}\${{ github.ref_name }}`),
    "mirror signatures carry the same exact tag identity",
  );
  assert.equal(
    release().match(/ghcr\.io\/corekraft\/kore\/mirror\b/g)?.length,
    1,
  );
});

test("the mirror job reads the full approved list, seeds plus approved images, from the catalog, never a second pin list", () => {
  const job = jobText("mirror");
  assert.match(job, /infra\/catalog\/seeds\.yaml/);
  assert.match(job, /infra\/catalog\/approved-images\.yaml/);
  assert.doesNotMatch(job, /@sha256:[0-9a-f]{64}/);
  assert.match(job, /\.evidence\.provenance/);
  assert.match(job, /\.seeds\[\]/);
  assert.match(job, /\.images\[\]/);
  assert.match(job, /duplicate mirror name/);
});

test("the mirror job has time to copy and sign every approved image", () => {
  assert.match(jobText("mirror"), /timeout-minutes: (?:[6-9]\d|\d{3})$/m);
});

test("the mirror job verifies the pulled digest, upstream provenance, and the copy before signing", () => {
  const job = jobText("mirror");
  const order = [
    /crane digest "\$ref"/,
    /verify_with_retry "\$label" "\$tuf_root" "\$verify_err" \\\n\s+--certificate-identity "\$upstream_identity"/,
    /link-mirror-package\.sh "\$MIRROR\/\$name"/,
    /crane copy "\$ref" "\$MIRROR\/\$name:\$tag"/,
    /cosign sign --yes "\$MIRROR\/\$name@\$digest"/,
    /verify_with_retry "\$label" "\$tuf_root" "\$verify_err" \\\n\s+--certificate-identity "\$IDENTITY"/,
  ];
  let at = -1;
  for (const step of order) {
    const found = job.search(step);
    assert.ok(found > at, `${step} present, after the previous step`);
    at = found;
  }
  assert.match(job, /--certificate-oidc-issuer "\$upstream_issuer"/);
  assert.match(job, /--certificate-oidc-issuer "\$ISSUER"/);
  assert.match(job, /\$pulled" != "\$digest"/);
  assert.match(job, /\$copied" != "\$digest"/);
  assert.match(job, /unsigned-upstream/);
  assert.doesNotMatch(job, /-regexp|--insecure-ignore-tlog|--key\b/);
  assert.doesNotMatch(job, /cosign sign[^\n]*:\$/);
});

test("each mirror package is created linked to this repository before the bit-identical copy, and the link image is never signed or locked", () => {
  const script = readFileSync(
    join(root, ".github/scripts/link-mirror-package.sh"),
    "utf8",
  );
  assert.match(script, /set -euo pipefail/);
  assert.match(script, /kore-link/);
  assert.match(script, /crane\[@\]\}" append/);
  assert.match(script, /crane\[@\]\}" mutate/);
  assert.match(
    script,
    /org\.opencontainers\.image\.source=https:\/\/github\.com\/corekraft\/kore/,
  );
  assert.match(script, /org\.opencontainers\.image\.description=/);
  assert.match(script, /crane\[@\]\}" digest "\$repo:kore-link"/);
  assert.doesNotMatch(script, /cosign/);
  const job = jobText("mirror");
  assert.match(job, /\.github\/scripts\/link-mirror-package\.sh/);
  assert.doesNotMatch(job, /cosign[^\n]*kore-link|kore-link[^\n]*cosign/);
  assert.doesNotMatch(job, /crane mutate|crane append/);
  assert.match(job, /\$copied" != "\$digest"/);
});

function releaseStepScript(name, text = release()) {
  const header = `      - name: ${name}\n        run: |\n`;
  const start = text.indexOf(header);
  assert.ok(start >= 0, `release.yaml has no step named "${name}"`);
  const lines = [];
  for (const line of text.slice(start + header.length).split("\n")) {
    if (line !== "" && !line.startsWith("          ")) break;
    lines.push(line.slice(10));
  }
  return lines.join("\n");
}

const stubDigest = `sha256:${"a".repeat(64)}`;
const stubMirror = "ghcr.io/corekraft/kore/mirror";
const stubUpstreamRef = `ghcr.io/example/kore-stub@${stubDigest}`;
const stubMirrorRef = `${stubMirror}/kore-stub@${stubDigest}`;
const stubIssuer = "https://token.actions.githubusercontent.com";
const stubIdentity =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v9.9.9";
const stubTag = "v9.9.9";
const stubNextDigest = `sha256:${"b".repeat(64)}`;
const stubNext = (name) => ({
  image: `ghcr.io/example/${name}@${stubNextDigest}`,
  evidence: {
    provenance: {
      signed: true,
      issuer: stubIssuer,
      identity:
        "https://github.com/example/kore-stub/release.yaml@refs/tags/v1.0.0",
    },
  },
});

const craneStub = [
  "#!/usr/bin/env bash",
  'printf \'%s\\n\' "crane $*" >> "$CALLS"',
  'case "$1" in',
  "  manifest)",
  '    case "$2" in *.sig) exit 0 ;; esac',
  '    grep -qxF "$2" "$HOLDS" ;;',
  "  digest)",
  '    case "$2" in',
  "      *@*) printf '%s\\n' \"${2##*@}\" ;;",
  '      *) awk -v ref="$2" \'$1 == ref { print $2 }\' "$TAGS" | grep . ;;',
  "    esac ;;",
  "  copy)",
  '    printf \'%s %s\\n\' "$3" "${2##*@}" >> "$TAGS"',
  '    printf \'%s\\n\' "${3%:*}@${2##*@}" >> "$HOLDS" ;;',
  "  tag)",
  '    digest="${2##*@}"',
  '    [ -n "$FAKE_TAG_DIGEST" ] && digest="$FAKE_TAG_DIGEST"',
  '    printf \'%s %s\\n\' "${2%@*}:$3" "$digest" >> "$TAGS" ;;',
  "esac",
  "",
].join("\n");

const quietStub = (name) =>
  ["#!/usr/bin/env bash", `printf '%s\\n' "${name} $*" >> "$CALLS"`, ""].join(
    "\n",
  );

const cosignStub = [
  "#!/usr/bin/env bash",
  'printf \'%s\\n\' "cosign $*" >> "$CALLS"',
  'ref="${*: -1}"',
  '[ "$1" = sign ] && printf \'start %s\\n\' "$ref" >> "$EVENTS"',
  'root="${TUF_ROOT:-$HOME/.sigstore}"',
  'mkdir -p "$root"',
  'trusted=$([ -f "$root/trusted_root.json" ] && echo yes || echo no)',
  'printf \'%s|%s|%s|%s|%s\\n\' "$1" "$ref" "${TUF_ROOT:-unset}" "$HOME" "$trusted" >> "$TUFLOG"',
  '[ "$1" = initialize ] && : > "$root/trusted_root.json"',
  'mkdir "$root/lock" 2>/dev/null || { echo "failed to persist metadata: $root is in use by another cosign" >&2; exit 1; }',
  'sleep 0.2; rmdir "$root/lock"',
  "n=0",
  "while read -r verb needle seconds code once; do",
  "  n=$((n + 1))",
  '  [ "$verb" = "$1" ] || continue',
  '  case "$ref" in *"$needle"*) ;; *) continue ;; esac',
  '  if [ "$once" = once ]; then mkdir "$RULES.$n" 2>/dev/null || continue; fi',
  '  sleep "$seconds"',
  '  [ "$code" = 0 ] || { echo "Error: stub $1 refused $ref" >&2; exit "$code"; }',
  'done < "$RULES"',
  '[ "$1" = sign ] && printf \'end %s\\n\' "$ref" >> "$EVENTS"',
  "exit 0",
  "",
].join("\n");

function runMirrorSteps({
  held,
  legacy = "false",
  tagDigest = "",
  extra = [],
  next = [],
  rules = "",
  workflowText = release(),
}) {
  const dir = mkdtempSync(join(tmpdir(), "kore-mirror-step-"));
  try {
    const bin = join(dir, "bin");
    const work = join(dir, "work");
    const calls = join(dir, "calls.log");
    const events = join(dir, "events.log");
    const tufLog = join(dir, "tuf.log");
    const rulesFile = join(dir, "rules.txt");
    const holds = join(dir, "holds");
    const tags = join(dir, "tags");
    const home = join(dir, "home");
    const tmpDir = join(dir, "tmp");
    mkdirSync(bin);
    mkdirSync(home);
    mkdirSync(tmpDir);
    mkdirSync(join(work, "infra", "catalog"), { recursive: true });
    mkdirSync(join(work, ".github", "scripts"), { recursive: true });
    writeFileSync(
      join(work, "infra", "catalog", "seeds.yaml"),
      JSON.stringify({
        seeds: [
          {
            image: stubUpstreamRef,
            catalogImage: "kore-stub",
            evidence: {
              provenance: {
                signed: true,
                issuer: stubIssuer,
                identity:
                  "https://github.com/example/kore-stub/release.yaml@refs/tags/v1.0.0",
              },
            },
          },
        ],
      }),
    );
    writeFileSync(
      join(work, "infra", "catalog", "approved-images.yaml"),
      JSON.stringify({
        images: extra.map((name) => ({
          ...(next.includes(name) ? { next: stubNext(name) } : {}),
          image: `ghcr.io/example/${name}@${stubDigest}`,
          name,
          evidence: {
            provenance: {
              signed: true,
              issuer: stubIssuer,
              identity:
                "https://github.com/example/kore-stub/release.yaml@refs/tags/v1.0.0",
            },
          },
        })),
      }),
    );
    writeFileSync(holds, held ? `${stubMirrorRef}\n` : "");
    writeFileSync(tags, "");
    writeFileSync(rulesFile, rules);
    writeFileSync(
      join(work, ".github", "scripts", "link-mirror-package.sh"),
      quietStub("link"),
      { mode: 0o755 },
    );
    writeFileSync(
      join(bin, "mise"),
      [
        "#!/usr/bin/env bash",
        '[ "$1" = exec ] && [ "$2" = -- ] || exit 2',
        "shift 2",
        'exec "$@"',
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    writeFileSync(join(bin, "crane"), craneStub, { mode: 0o755 });
    writeFileSync(join(bin, "cosign"), cosignStub, { mode: 0o755 });
    const env = {
      PATH: `${bin}:${process.env.PATH}`,
      CALLS: calls,
      EVENTS: events,
      TUFLOG: tufLog,
      RULES: rulesFile,
      HOLDS: holds,
      TAGS: tags,
      FAKE_TAG_DIGEST: tagDigest,
      MIRROR: stubMirror,
      TAG: stubTag,
      IDENTITY: stubIdentity,
      ISSUER: stubIssuer,
      MIRROR_LEGACY_SIGNATURE: legacy,
      HOME: home,
      TMPDIR: tmpDir,
      COSIGN_VERIFY_RETRY_SECONDS: "0",
    };
    const mirror = spawnSync(
      "bash",
      [
        "--noprofile",
        "--norc",
        "-eo",
        "pipefail",
        "-c",
        releaseStepScript(
          "Mirror, verify, and sign each approved platform image",
          workflowText,
        ),
      ],
      { cwd: work, encoding: "utf8", env },
    );
    const lockScript = releaseStepScript("Write the platform image lock");
    const lock =
      mirror.status === 0
        ? spawnSync("bash", ["-c", lockScript], {
            cwd: work,
            encoding: "utf8",
            env,
          })
        : null;
    const lockFile = join(work, "platform-images.lock.json");
    const linesOf = (file) =>
      existsSync(file)
        ? readFileSync(file, "utf8")
            .split("\n")
            .filter((line) => line !== "")
        : [];
    return {
      status: mirror.status,
      stdout: mirror.stdout,
      stderr: mirror.stderr,
      calls: linesOf(calls),
      events: linesOf(events),
      tuf: linesOf(tufLog).map((line) => {
        const [verb, ref, root, seenHome, trusted] = line.split("|");
        return { verb, ref, root, home: seenHome, trusted };
      }),
      home,
      leftovers: readdirSync(tmpDir),
      lockStatus: lock?.status,
      lock: existsSync(lockFile) ? readFileSync(lockFile, "utf8") : null,
      entriesWritten: existsSync(join(work, "entries.ndjson")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function assertCallsInOrder(calls, expected) {
  let at = -1;
  for (const call of expected) {
    const found = calls.indexOf(call);
    assert.ok(found >= 0, `missing call: ${call}\ncalls:\n${calls.join("\n")}`);
    assert.ok(
      found > at,
      `${call} ran before the step before it\ncalls:\n${calls.join("\n")}`,
    );
    at = found;
  }
}

test("a mirror with the digest links, adds the tag, then signs, copying no layer", () => {
  const run = runMirrorSteps({ held: true });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(
    run.calls.filter((call) => call.startsWith("crane copy")),
    [],
  );
  assertCallsInOrder(run.calls, [
    `link ${stubMirror}/kore-stub`,
    `crane tag ${stubMirrorRef} ${stubTag}`,
    `cosign sign --yes ${stubMirrorRef}`,
    `cosign verify --certificate-identity ${stubIdentity} --certificate-oidc-issuer ${stubIssuer} ${stubMirrorRef}`,
  ]);
});

test("a mirror without the digest links, copies, then signs and verifies", () => {
  const run = runMirrorSteps({ held: false });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(
    run.calls.filter((call) => call.startsWith("crane tag")),
    [],
  );
  assertCallsInOrder(run.calls, [
    `link ${stubMirror}/kore-stub`,
    `crane copy ${stubUpstreamRef} ${stubMirror}/kore-stub:${stubTag}`,
    `cosign sign --yes ${stubMirrorRef}`,
    `cosign verify --certificate-identity ${stubIdentity} --certificate-oidc-issuer ${stubIssuer} ${stubMirrorRef}`,
  ]);
});

test("a held and a copied digest write one platform image lock", () => {
  const held = runMirrorSteps({ held: true });
  const copied = runMirrorSteps({ held: false });
  assert.equal(held.status, 0, held.stderr);
  assert.equal(copied.status, 0, copied.stderr);
  assert.equal(held.lockStatus, 0);
  assert.equal(held.lock, copied.lock);
  assert.equal(
    JSON.parse(held.lock).entries["kore-stub"].mirror,
    stubMirrorRef,
  );
});

test("a held digest keeps the legacy .sig form when the flag is true", () => {
  const run = runMirrorSteps({ held: true, legacy: "true" });
  assert.equal(run.status, 0, run.stderr);
  assertCallsInOrder(run.calls, [
    `crane tag ${stubMirrorRef} ${stubTag}`,
    `cosign sign --yes ${stubMirrorRef}`,
    `cosign sign --yes --new-bundle-format=false --use-signing-config=false ${stubMirrorRef}`,
    `crane manifest ${stubMirror}/kore-stub:sha256-${"a".repeat(64)}.sig`,
  ]);
});

test("a held digest whose tag resolves elsewhere fails before signing", () => {
  const run = runMirrorSteps({
    held: true,
    tagDigest: `sha256:${"b".repeat(64)}`,
  });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /differs from upstream/);
  assert.deepEqual(
    run.calls.filter((call) => call.startsWith("cosign sign")),
    [],
  );
});

const utcStamp = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z";

function assertLinesInOrder(text, patterns) {
  let at = -1;
  for (const pattern of patterns) {
    const found = text.search(pattern);
    assert.ok(found >= 0, `no line matches ${pattern}\noutput:\n${text}`);
    assert.ok(
      found > at,
      `${pattern} printed before the line before it\noutput:\n${text}`,
    );
    at = found;
  }
}

test("each image prints the UTC time before and after cosign sign, and before and after cosign verify", () => {
  const run = runMirrorSteps({ held: false });
  assert.equal(run.status, 0, run.stderr);
  assertLinesInOrder(run.stdout, [
    new RegExp(`^kore-stub: before cosign sign ${utcStamp}$`, "m"),
    new RegExp(`^kore-stub: after cosign sign ${utcStamp}$`, "m"),
    new RegExp(`^kore-stub: before cosign verify ${utcStamp}$`, "m"),
    new RegExp(`^kore-stub: after cosign verify ${utcStamp}$`, "m"),
  ]);
});

test("the mirror step signs at most eight images at a time, and runs more than one at once", () => {
  const extra = Array.from({ length: 11 }, (_, i) => `kore-stub-${i + 1}`);
  const run = runMirrorSteps({ held: false, extra, rules: "sign / 0.3 0\n" });
  assert.equal(run.status, 0, run.stderr);
  const starts = run.events.filter((event) => event.startsWith("start "));
  assert.equal(starts.length, 12, run.events.join("\n"));
  let running = 0;
  let peak = 0;
  for (const event of run.events) {
    running += event.startsWith("start ") ? 1 : -1;
    peak = Math.max(peak, running);
  }
  assert.ok(peak <= 8, `${peak} images were signed at the same time`);
  assert.ok(peak > 1, "images were signed one at a time, not in parallel");
});

test("one failed image fails the step with the exit code of the first failed image in catalog order, and names the exit code of each failed image", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1", "kore-stub-2", "kore-stub-3"],
    rules: "sign /kore-stub-1@ 0 7\nsign /kore-stub-2@ 0 9\n",
  });
  assert.equal(run.status, 7, run.stderr);
  assert.match(
    run.stderr,
    /kore-stub-1 sha256:a{64} \(approved\): mirror failed with exit 7/,
  );
  assert.match(
    run.stderr,
    /kore-stub-2 sha256:a{64} \(approved\): mirror failed with exit 9/,
  );
});

test("when image 1 fails at once among more than eight images, the step starts at most nine images and writes no lock", () => {
  const extra = Array.from({ length: 10 }, (_, i) => `kore-stub-${i + 1}`);
  const slow = extra.slice(1).map((name) => `sign /${name}@ 0.5 0`);
  const run = runMirrorSteps({
    held: false,
    extra,
    rules:
      ["sign /kore-stub@ 0.5 0", "sign /kore-stub-1@ 0 7", ...slow].join("\n") +
      "\n",
  });
  assert.equal(run.status, 7, run.stderr);
  const starts = run.events.filter((event) => event.startsWith("start "));
  assert.ok(
    starts.length <= 9,
    `${starts.length} images started, the step allows at most 9\nevents:\n${run.events.join("\n")}`,
  );
  assert.equal(run.lock, null, "the failed step wrote a platform image lock");
  assert.equal(
    run.entriesWritten,
    false,
    "the failed step wrote entries.ndjson",
  );
});

test("the lock lists the images in catalog order, byte-identical, when a later image finishes first", () => {
  const extra = ["kore-stub-1", "kore-stub-2"];
  const slow = runMirrorSteps({
    held: false,
    extra,
    rules: "sign /kore-stub-1@ 1 0\n",
  });
  const fast = runMirrorSteps({ held: false, extra });
  assert.equal(slow.status, 0, slow.stderr);
  assert.equal(fast.status, 0, fast.stderr);
  assert.ok(
    slow.events.indexOf(`end ${stubMirror}/kore-stub-2@${stubDigest}`) <
      slow.events.indexOf(`end ${stubMirror}/kore-stub-1@${stubDigest}`),
    `kore-stub-2 did not finish before kore-stub-1\nevents:\n${slow.events.join("\n")}`,
  );
  assert.equal(slow.lock, fast.lock);
  assert.deepEqual(Object.keys(JSON.parse(slow.lock).entries), [
    "kore-stub",
    "kore-stub-1",
    "kore-stub-2",
  ]);
});

const frozenSequentialRelease = join(
  dirname(fileURLToPath(import.meta.url)),
  "frozen-release-sequential-mirror.yaml",
);

test("the parallel step writes a lock byte-identical to the lock of the frozen sequential step from commit 60abc759, with images finishing out of catalog order", () => {
  const extra = Array.from({ length: 10 }, (_, i) => `kore-stub-${i + 1}`);
  const rules =
    [
      "sign /kore-stub@ 0.6 0",
      ...extra.map(
        (name, i) => `sign /${name}@ ${((10 - i) * 0.05).toFixed(2)} 0`,
      ),
    ].join("\n") + "\n";
  const sequential = runMirrorSteps({
    held: false,
    extra,
    rules,
    workflowText: readFileSync(frozenSequentialRelease, "utf8"),
  });
  const parallel = runMirrorSteps({ held: false, extra, rules });
  assert.equal(sequential.status, 0, sequential.stderr);
  assert.equal(parallel.status, 0, parallel.stderr);
  const finished = parallel.events
    .filter((event) => event.startsWith("end "))
    .map((event) => event.split("/").pop().split("@")[0]);
  assert.notDeepEqual(
    finished,
    ["kore-stub", ...extra],
    "the images finished in catalog order, so the test proves no reordering",
  );
  assert.notEqual(sequential.lock, null);
  assert.equal(parallel.lock, sequential.lock);
  assert.deepEqual(Object.keys(JSON.parse(parallel.lock).entries), [
    "kore-stub",
    ...extra,
  ]);
});

test("each image keeps its steps in order, link, copy, sign, then verify, while the images run side by side", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1", "kore-stub-2"],
  });
  assert.equal(run.status, 0, run.stderr);
  for (const name of ["kore-stub-1", "kore-stub-2"]) {
    const ref = `${stubMirror}/${name}@${stubDigest}`;
    assertCallsInOrder(
      run.calls.filter((call) => call.includes(`${stubMirror}/${name}`)),
      [
        `link ${stubMirror}/${name}`,
        `crane copy ghcr.io/example/${name}@${stubDigest} ${stubMirror}/${name}:${stubTag}`,
        `cosign sign --yes ${ref}`,
        `cosign verify --certificate-identity ${stubIdentity} --certificate-oidc-issuer ${stubIssuer} ${ref}`,
      ],
    );
  }
});

const describeTuf = (run) =>
  run.tuf
    .map((call) => `${call.verb} ${call.ref} root=${call.root}`)
    .join("\n");
const countCalls = (run, verb, image) =>
  run.calls.filter(
    (call) => call.startsWith(`cosign ${verb} `) && call.includes(image),
  ).length;
const retryLines = (run) =>
  run.stdout
    .split("\n")
    .filter((line) => line.includes("cosign verify failed"));

test("the step runs cosign initialize once, before the first image, and no cosign call changes HOME", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1", "kore-stub-2"],
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.tuf.filter((call) => call.verb === "initialize").length,
    1,
    describeTuf(run),
  );
  assert.equal(run.tuf[0].verb, "initialize", describeTuf(run));
  assert.notEqual(
    run.tuf[0].root,
    "unset",
    "cosign initialize ran without TUF_ROOT",
  );
  for (const call of run.tuf) {
    assert.equal(call.home, run.home, `cosign ${call.verb} changed HOME`);
  }
});

test("each image copies the warm TUF folder, runs its cosign calls in its own copy, and removes the copy when it ends", () => {
  const extra = ["kore-stub-1", "kore-stub-2"];
  const run = runMirrorSteps({ held: false, extra });
  assert.equal(run.status, 0, run.stderr);
  const folders = new Set();
  for (const name of ["kore-stub", ...extra]) {
    const calls = run.tuf.filter((call) => call.ref.includes(`/${name}@`));
    assert.deepEqual(
      calls.map((call) => call.verb),
      ["verify", "sign", "verify"],
      describeTuf(run),
    );
    const own = [...new Set(calls.map((call) => call.root))];
    assert.equal(own.length, 1, `${name} used ${own.join(", ")}`);
    assert.notEqual(own[0], "unset", `${name} ran cosign without TUF_ROOT`);
    assert.ok(
      calls.every((call) => call.trusted === "yes"),
      `${name} did not start from the warm copy`,
    );
    folders.add(own[0]);
  }
  assert.equal(
    folders.size,
    extra.length + 1,
    "two images shared a TUF folder",
  );
  assert.deepEqual(run.leftovers, [], "a job left its TUF folder behind");
});

test("a cosign verify that fails once passes on its second run, prints one retry line with the image name and the first error, and waits COSIGN_VERIFY_RETRY_SECONDS, which defaults to 10", () => {
  assert.match(release(), /COSIGN_VERIFY_RETRY_SECONDS:-10\}/);
  const run = runMirrorSteps({
    held: false,
    rules: "verify mirror/kore-stub@ 0 1 once\n",
  });
  assert.equal(run.status, 0, run.stderr);
  const retries = retryLines(run);
  assert.equal(retries.length, 1, run.stdout);
  assert.match(
    retries[0],
    /^kore-stub sha256:a{64} \(approved\): cosign verify failed, retrying once .*Error: stub verify refused .*\/kore-stub@sha256:/,
  );
  assert.equal(countCalls(run, "verify", "mirror/kore-stub@"), 2);
});

test("a cosign verify that fails on its retry too fails the image with the exit code of that retry, and the step fails", () => {
  const run = runMirrorSteps({
    held: false,
    rules: "verify mirror/kore-stub@ 0 7\n",
  });
  assert.equal(run.status, 7, run.stderr);
  assert.equal(retryLines(run).length, 1, run.stdout);
  assert.match(
    run.stderr,
    /kore-stub sha256:a{64} \(approved\): mirror failed with exit 7/,
  );
  assert.equal(run.lock, null, "the failed step wrote a platform image lock");
});

test("a cosign sign that fails fails the image at once, with one sign call and no retry", () => {
  const run = runMirrorSteps({
    held: false,
    rules: "sign mirror/kore-stub@ 0 5 once\n",
  });
  assert.equal(run.status, 5, run.stderr);
  assert.equal(
    countCalls(run, "sign", "mirror/kore-stub@"),
    1,
    run.calls.join("\n"),
  );
  assert.equal(retryLines(run).length, 0, run.stdout);
  assert.match(
    run.stderr,
    /kore-stub sha256:a{64} \(approved\): mirror failed with exit 5/,
  );
});

test("a next digest that fails to sign is named in the failure message by its image name, its digest and the word next", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1"],
    next: ["kore-stub-1"],
    rules: `sign ${stubNextDigest} 0 5\n`,
  });
  assert.equal(run.status, 5, run.stderr);
  assert.match(
    run.stderr,
    new RegExp(
      `kore-stub-1 ${stubNextDigest} \\(next\\): mirror failed with exit 5`,
    ),
  );
});

test("a cosign verify retry of a next digest names its image name, its digest and the word next", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1"],
    next: ["kore-stub-1"],
    rules: `verify ${stubNextDigest} 0 1 once\n`,
  });
  assert.equal(run.status, 0, run.stderr);
  const retries = retryLines(run);
  assert.equal(retries.length, 1, run.stdout);
  assert.match(
    retries[0],
    new RegExp(
      `^kore-stub-1 ${stubNextDigest} \\(next\\): cosign verify failed, retrying once`,
    ),
  );
});

test("a next digest is copied under the next tag, signed and verified, and no other tag moves to it", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1"],
    next: ["kore-stub-1"],
  });
  assert.equal(run.status, 0, run.stderr);
  const nextRef = `${stubMirror}/kore-stub-1@${stubNextDigest}`;
  assert.deepEqual(
    run.calls.filter(
      (call) => call.startsWith("crane copy") && call.includes(stubNextDigest),
    ),
    [
      `crane copy ghcr.io/example/kore-stub-1@${stubNextDigest} ${stubMirror}/kore-stub-1:${stubTag}-next`,
    ],
  );
  assertCallsInOrder(
    run.calls.filter((call) => call.includes(stubNextDigest)),
    [
      `crane copy ghcr.io/example/kore-stub-1@${stubNextDigest} ${stubMirror}/kore-stub-1:${stubTag}-next`,
      `cosign sign --yes ${nextRef}`,
      `cosign verify --certificate-identity ${stubIdentity} --certificate-oidc-issuer ${stubIssuer} ${nextRef}`,
    ],
  );
});

test("the approved digest of an image with a next digest keeps the release tag and its own signature", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1"],
    next: ["kore-stub-1"],
  });
  assert.equal(run.status, 0, run.stderr);
  const approvedRef = `${stubMirror}/kore-stub-1@${stubDigest}`;
  assertCallsInOrder(
    run.calls.filter((call) => call.includes(stubDigest)),
    [
      `crane copy ghcr.io/example/kore-stub-1@${stubDigest} ${stubMirror}/kore-stub-1:${stubTag}`,
      `cosign sign --yes ${approvedRef}`,
      `cosign verify --certificate-identity ${stubIdentity} --certificate-oidc-issuer ${stubIssuer} ${approvedRef}`,
    ],
  );
});

test("a next digest stays out of the platform image lock, which holds only the approved digests", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub-1"],
    next: ["kore-stub-1"],
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.lockStatus, 0);
  const entries = JSON.parse(run.lock).entries;
  assert.deepEqual(Object.keys(entries).sort(), ["kore-stub", "kore-stub-1"]);
  assert.equal(
    entries["kore-stub-1"].mirror,
    `${stubMirror}/kore-stub-1@${stubDigest}`,
  );
  assert.equal(run.lock.includes(stubNextDigest), false);
});

test("a repeated mirror name stops the step before any copy, even when the repeated image has a next digest", () => {
  const run = runMirrorSteps({
    held: false,
    extra: ["kore-stub"],
    next: ["kore-stub"],
  });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /duplicate mirror name: kore-stub/);
  assert.deepEqual(run.calls, []);
});

test("the mirror job emits a versioned platform image lock artifact beside the app lock", () => {
  const job = jobText("mirror");
  assert.match(job, /platform-images\.lock\.json/);
  assert.match(job, /version: 1/);
  assert.match(job, /authorizedSigners: \[\$signer\]/);
  for (const field of [
    "upstream",
    "upstreamDigest",
    "mirror",
    "provenance",
    "signer",
  ]) {
    assert.match(job, new RegExp(`\\b${field}\\b`), field);
  }
  assert.match(job, /upload-artifact@[0-9a-f]{40}$/m);
  assert.match(job, /name: platform-images\.lock\.json/);
  assert.match(job, /if-no-files-found: error/);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
});

test("the released image names its public source repository so GHCR links and publishes it", () => {
  const dockerfile = readFileSync(
    join(root, "apps/reference/Dockerfile"),
    "utf8",
  );
  assert.match(
    dockerfile,
    /^LABEL org\.opencontainers\.image\.source="https:\/\/github\.com\/corekraft\/kore"$/m,
  );
});

test("the platform image lock is attached to the GitHub release by a job that holds no signing permission", () => {
  const job = jobText("attach-lock");
  assert.match(job, /^ {4}needs: mirror$/m);
  assert.match(
    job,
    /^ {4}if: github\.ref_type == 'tag' && github\.event_name != 'schedule'$/m,
  );
  assert.match(job, /^ {6}contents: write$/m);
  assert.doesNotMatch(job, /id-token|packages:|actions: write|pull-requests/);
  assert.match(job, /download-artifact@[0-9a-f]{40}$/m);
  assert.match(job, /name: platform-images\.lock\.json/);
  assert.match(job, /gh release upload "\$TAG" platform-images\.lock\.json/);
  assert.match(job, /cmp /);
  assert.doesNotMatch(job, /--clobber/);
  assert.doesNotMatch(job, /actions\/checkout|cosign|crane|mise/);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
  assert.doesNotMatch(job, /\$\{\{[^}]*\}\}[^\n]*gh release/);
});

const nightlyFailureJob = () => {
  const text = readFileSync(join(workflows, "nightly.yml"), "utf8");
  const match = text.match(
    /^ {2}failure-issue:\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/m,
  );
  assert.ok(match, "job failure-issue exists in nightly.yml");
  return match[1] ?? "";
};

const nightlyJob = (name) => {
  const text = readFileSync(join(workflows, "nightly.yml"), "utf8");
  const match = text.match(
    new RegExp(
      `^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[\\w-]+:\\n|(?![\\s\\S]))`,
      "m",
    ),
  );
  assert.ok(match, `job ${name} exists in nightly.yml`);
  return match[1] ?? "";
};

test("the live and integration jobs run on a dispatch run of any ref, and on the schedule of main only", () => {
  for (const name of ["live", "integration"]) {
    assert.match(
      nightlyJob(name),
      /^ {4}if: github\.event_name == 'workflow_dispatch' \|\| \(github\.event_name == 'schedule' && github\.ref == 'refs\/heads\/main'\)$/m,
      name,
    );
  }
});

test("the live job holds exactly contents read and actions read, the second for the lock artifact, and reads no secret but GITHUB_TOKEN", () => {
  const job = nightlyJob("live");
  assert.match(
    job,
    /^ {4}permissions:\n {6}contents: read\n {6}actions: read\n/m,
  );
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
});

test("the failure-issue job waits for the integration and live jobs and runs only on the scheduled main run", () => {
  const job = nightlyFailureJob();
  assert.match(job, /^ {4}needs: \[integration, live\]$/m);
  assert.match(
    job,
    /^ {4}if: always\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\) && github\.ref == 'refs\/heads\/main'$/m,
  );
});

test("the failure-issue job holds exactly the scopes the signer guard allows it: issues write, actions read, contents read", () => {
  const perms = nightlyFailureJob().match(
    /^ {4}permissions:\n((?: {6}.+\n)+)/m,
  )?.[1];
  assert.equal(
    perms,
    "      issues: write\n      actions: read\n      contents: read\n",
  );
});

test("the failure-issue job checks out only main, without credentials, and reads no secret but GITHUB_TOKEN", () => {
  const job = nightlyFailureJob();
  const uses = job.match(/^ {6}- uses: .+$/gm) ?? [];
  assert.deepEqual(uses, [
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
  ]);
  assert.match(job, /^ {10}persist-credentials: false$/m);
  assert.doesNotMatch(job, /^ {10}ref:/m);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
  assert.match(job, /^ {6}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
});

test("the failure-issue job runs its script, fed the integration and the live results", () => {
  const job = nightlyFailureJob();
  assert.match(
    job,
    /^ {6}INTEGRATION_RESULT: \$\{\{ needs\.integration\.result \}\}$/m,
  );
  assert.match(job, /^ {6}LIVE_RESULT: \$\{\{ needs\.live\.result \}\}$/m);
  assert.match(job, /^ {8}run: \.github\/scripts\/nightly-failure-issue\.sh$/m);
});

const failureScript = join(
  root,
  ".github",
  "scripts",
  "nightly-failure-issue.sh",
);
const issueTitle = "Nightly run is red";
const runUrl = "https://github.com/corekraft/kore/actions/runs/42";
const failingLog = [
  "integration\tRun the integration tier\t2026-11-13T03:20:00Z \t FAIL  tools/harness/integration/a.spec.ts > suite > first",
  "integration\tRun the integration tier\t2026-11-13T03:20:01Z \t FAIL  tools/harness/integration/b.spec.ts > second",
  "integration\tRun the integration tier\t2026-11-13T03:20:02Z \t ✓ tools/harness/integration/c.spec.ts > fine",
  "",
].join("\n");

function runFailureScript({
  result,
  live = "success",
  open = "",
  log = failingLog,
  jobId = "99",
  apiFails = false,
  logFails = false,
}) {
  const dir = mkdtempSync(join(tmpdir(), "kore-nightly-issue-"));
  try {
    const bin = join(dir, "bin");
    const temp = join(dir, "temp");
    const calls = join(dir, "calls.log");
    const logFile = join(dir, "run.log");
    mkdirSync(bin);
    mkdirSync(temp);
    writeFileSync(logFile, log);
    writeFileSync(
      join(bin, "gh"),
      [
        "#!/usr/bin/env bash",
        'printf \'%s\\n\' "$*" >> "$CALLS"',
        'case "$1" in',
        '  api) [ "$FAKE_API_FAIL" = 1 ] && exit 1; printf \'%s\\n\' "$FAKE_JOB_ID" ;;',
        '  issue) if [ "$2" = list ]; then printf \'%s\\n\' "$FAKE_OPEN"; fi ;;',
        "  run)",
        '    case "$*" in',
        '      *--job*) [ "$FAKE_LOG_FAIL" = 1 ] && exit 1; cat "$FAKE_LOG" ;;',
        '      *) echo "run $3 is still in progress; its logs are not available" >&2; exit 1 ;;',
        "    esac ;;",
        "esac",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const run = spawnSync("bash", [failureScript], {
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        GH_TOKEN: "token",
        GITHUB_REPOSITORY: "corekraft/kore",
        GITHUB_RUN_ID: "42",
        GITHUB_SERVER_URL: "https://github.com",
        INTEGRATION_RESULT: result,
        LIVE_RESULT: live,
        RUNNER_TEMP: temp,
        CALLS: calls,
        FAKE_OPEN: open,
        FAKE_LOG: logFile,
        FAKE_JOB_ID: jobId,
        FAKE_API_FAIL: apiFails ? "1" : "",
        FAKE_LOG_FAIL: logFails ? "1" : "",
      },
    });
    const lines = existsSync(calls)
      ? readFileSync(calls, "utf8")
          .split("\n")
          .filter((line) => line !== "")
      : [];
    const made = lines.filter(
      (line) => !line.startsWith("issue list") && !line.startsWith("api "),
    );
    const queries = lines.filter((line) => line.startsWith("api "));
    const bodyFile = join(temp, "nightly-failure-body.md");
    return {
      status: run.status,
      stderr: run.stderr,
      made,
      queries,
      tempDir: temp,
      body: existsSync(bodyFile) ? readFileSync(bodyFile, "utf8") : null,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const redBody = [
  `The nightly run failed in run 42: ${runUrl}`,
  "",
  "Failing job: integration",
  "Named failures:",
  "```text",
  "tools/harness/integration/a.spec.ts > suite > first",
  "tools/harness/integration/b.spec.ts > second",
  "```",
  "",
  "Updated by each red nightly run; closed by the first run where both jobs are green.",
  "",
].join("\n");

test("a red integration run with no open failure issue opens exactly one, naming the failing tests", () => {
  const run = runFailureScript({ result: "failure" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue create --repo corekraft/kore --title ${issueTitle} --label ready-for-agent --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.equal(run.body, redBody);
});

test("a red run with an open failure issue updates that issue, under the current title, and opens no other", () => {
  const run = runFailureScript({ result: "failure", open: "7" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue edit 7 --repo corekraft/kore --title ${issueTitle} --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.equal(run.body, redBody);
});

test("a green run of both jobs closes the open failure issue and opens nothing", () => {
  const run = runFailureScript({ result: "success", open: "7" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "issue close 7 --repo corekraft/kore --reason completed --comment The nightly run is green in run 42, the integration and the live job both: https://github.com/corekraft/kore/actions/runs/42",
  ]);
});

test("a red live job alone opens the issue, naming the live job, while the integration job is green", () => {
  const run = runFailureScript({ result: "success", live: "failure" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue create --repo corekraft/kore --title ${issueTitle} --label ready-for-agent --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.match(run.body ?? "", /^Failing job: live$/m);
  assert.doesNotMatch(run.body ?? "", /^Failing job: integration$/m);
});

test("a red live job updates the open failure issue, and a green integration job does not close it", () => {
  const run = runFailureScript({
    result: "success",
    live: "failure",
    open: "7",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue edit 7 --repo corekraft/kore --title ${issueTitle} --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
});

test("a red run of both jobs names both jobs in the issue body", () => {
  const run = runFailureScript({ result: "failure", live: "failure" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.body ?? "", /^Failing job: integration$/m);
  assert.match(run.body ?? "", /^Failing job: live$/m);
});

test("a green integration job closes nothing while the live job is cancelled", () => {
  const run = runFailureScript({
    result: "success",
    live: "cancelled",
    open: "7",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, []);
});

test("a green run with no open failure issue does nothing", () => {
  const run = runFailureScript({ result: "success" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, []);
});

test("a cancelled or skipped integration run neither opens, updates nor closes an issue", () => {
  for (const result of ["cancelled", "skipped"]) {
    const run = runFailureScript({ result, open: "7" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.made, [], result);
  }
});

test("a red run whose log names no failing test still opens the issue, pointing at the run", () => {
  const run = runFailureScript({ result: "failure", log: "nothing failed\n" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.body,
    [
      `The nightly run failed in run 42: ${runUrl}`,
      "",
      "Failing job: integration",
      "No failing test is named in the log; open the run.",
      "",
      "Updated by each red nightly run; closed by the first run where both jobs are green.",
      "",
    ].join("\n"),
  );
});

test("a red run opens the issue even when the in-progress run refuses the run-level log, by fetching the integration job's log instead", () => {
  const run = runFailureScript({ result: "failure", jobId: "99" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.queries, [
    'api repos/corekraft/kore/actions/runs/42/jobs --jq .jobs[] | select(.name == "integration") | .id',
  ]);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue create --repo corekraft/kore --title ${issueTitle} --label ready-for-agent --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.match(
    run.body ?? "",
    /tools\/harness\/integration\/a\.spec\.ts > suite > first/,
  );
});

test("a red run whose integration job id cannot be found still opens the issue, pointing at the run", () => {
  const run = runFailureScript({ result: "failure", jobId: "" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    `issue create --repo corekraft/kore --title ${issueTitle} --label ready-for-agent --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.match(
    run.body ?? "",
    /^No failing test is named in the log; open the run\.$/m,
  );
});

test("a red run whose job log cannot be fetched still opens the issue, pointing at the run", () => {
  const run = runFailureScript({ result: "failure", logFails: true });
  assert.equal(run.status, 0, run.stderr);
  assert.match(
    run.body ?? "",
    /^No failing test is named in the log; open the run\.$/m,
  );
  assert.equal(run.made.at(-1)?.startsWith("issue create "), true);
});

test("a red run whose job id lookup fails still opens the issue, pointing at the run", () => {
  const run = runFailureScript({ result: "failure", apiFails: true });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.made.at(-1)?.startsWith("issue create "), true);
  assert.match(
    run.body ?? "",
    /^No failing test is named in the log; open the run\.$/m,
  );
});

const namesBody = (names) =>
  [
    `The nightly run failed in run 42: ${runUrl}`,
    "",
    "Failing job: integration",
    "Named failures:",
    ...names,
    "",
    "Updated by each red nightly run; closed by the first run where both jobs are green.",
    "",
  ].join("\n");

test("failing test names are cut to 200 characters and stripped of control and ANSI characters", () => {
  const long = "a".repeat(250);
  const log = [
    `integration\tRun\t2026-11-13T03:20:00Z \t FAIL  \u001b[31m${long}\u001b[0m`,
    "integration\tRun\t2026-11-13T03:20:01Z \t FAIL  bell\u0007name\tand tab",
    "",
  ].join("\n");
  const run = runFailureScript({ result: "failure", log });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.body,
    namesBody(["```text", "a".repeat(200), "bellname and tab", "```"]),
  );
});

test("a test name with backticks is fenced by a longer fence, so the names cannot close the block", () => {
  const log = "integration\tRun\t2026-11-13T03:20:00Z \t FAIL  x ``` y\n";
  const run = runFailureScript({ result: "failure", log });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.body, namesBody(["````text", "x ``` y", "````"]));
});

test("names are listed inside the code block, so a mention or an issue reference in a name pings no one", () => {
  const log =
    "integration\tRun\t2026-11-13T03:20:00Z \t FAIL  @corekraft/team fixes #419\n";
  const run = runFailureScript({ result: "failure", log });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.body,
    namesBody(["```text", "@corekraft/team fixes #419", "```"]),
  );
});

test("at most 50 failing test names are listed", () => {
  const log = Array.from(
    { length: 60 },
    (_, i) =>
      `integration\tRun\t2026-11-13T03:20:00Z \t FAIL  t${String(i + 1).padStart(2, "0")}`,
  ).join("\n");
  const run = runFailureScript({ result: "failure", log });
  assert.equal(run.status, 0, run.stderr);
  const listed = (run.body ?? "")
    .split("\n")
    .filter((line) => /^t\d\d$/.test(line));
  assert.equal(listed.length, 50);
  assert.equal(listed.at(-1), "t50");
});

const gateRuns = (event, ref) => {
  const gate = nightlyFailureJob().match(/^ {4}if: (.+)$/m)?.[1] ?? "";
  const js = gate
    .replace(/always\(\)/g, "true")
    .replace(/github\.event_name/g, JSON.stringify(event))
    .replace(/github\.ref/g, JSON.stringify(ref))
    .replace(/'/g, '"');
  return new Function(`return (${js});`)();
};

test("the failure-issue job runs for a scheduled or dispatched run on main, and never for a pull request or another ref", () => {
  assert.equal(gateRuns("schedule", "refs/heads/main"), true);
  assert.equal(gateRuns("workflow_dispatch", "refs/heads/main"), true);
  assert.equal(gateRuns("pull_request", "refs/pull/1/merge"), false);
  assert.equal(gateRuns("workflow_dispatch", "refs/heads/feature"), false);
  assert.equal(gateRuns("schedule", "refs/heads/feature"), false);
  assert.equal(gateRuns("push", "refs/heads/main"), false);
});

test("static-checks reads issues and pull requests, and only the knowledge-base step holds the workflow token", () => {
  const job =
    readFileSync(join(workflows, "full.yml"), "utf8")
      .split("\n  static-checks:\n")[1]
      ?.split("\n  full:\n")[0] ?? "";
  assert.match(
    job,
    /\n    permissions:\n      contents: read\n      issues: read\n      pull-requests: read\n/,
  );
  const step =
    job
      .split("      - name: Knowledge base\n")[1]
      ?.split("\n      - name:")[0] ?? "";
  assert.match(
    step,
    /^        env:\n          GH_TOKEN: \$\{\{ github\.token \}\}\n/,
  );
  assert.equal(
    job.match(/GH_TOKEN/g)?.length,
    1,
    "only the Knowledge base step takes GH_TOKEN",
  );
  assert.match(job, /persist-credentials: false/);
});

const releaseGuardScript = join(
  root,
  ".github",
  "scripts",
  "release-tag-guard.sh",
);
const fakeGh = [
  "#!/usr/bin/env bash",
  'printf \'%s\\n\' "$*" >> "$CALLS"',
  'case "$1" in',
  "  api) printf '%s\\n' \"$FAKE_REFS\" ;;",
  "  run)",
  '    branch=""',
  '    status=""',
  '    prev=""',
  '    for arg in "$@"; do',
  '      case "$prev" in',
  '        --branch) branch="$arg" ;;',
  '        --status) status="$arg" ;;',
  "      esac",
  '      prev="$arg"',
  "    done",
  "    count=0",
  "    while read -r tag state; do",
  '      [ "$tag" = "$branch" ] || continue',
  '      if [ -z "$status" ] || [ "$state" = "$status" ]; then count=$((count + 1)); fi',
  '    done < "$TAG_RUNS"',
  '    echo "$count" ;;',
  "  workflow)",
  '    if [ "$FAKE_DISPATCH_FAILS" = 1 ]; then',
  '      echo "HTTP 422: Workflow does not have workflow_dispatch trigger" >&2',
  "      exit 1",
  "    fi",
  '    ref=""',
  '    prev=""',
  '    for arg in "$@"; do [ "$prev" = --ref ] && ref="$arg"; prev="$arg"; done',
  '    printf \'%s success\\n\' "${ref#refs/tags/}" >> "$TAG_RUNS" ;;',
  "esac",
  "",
].join("\n");

function dispatchedRefs(calls) {
  if (!existsSync(calls)) {
    return [];
  }
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("workflow run "))
    .map((line) => line.split(" --ref ")[1]);
}

function releaseGuardSandbox({
  refs = [],
  runs = [],
  flag,
  dispatchFails = false,
  useRepoOverlay = false,
}) {
  const dir = mkdtempSync(join(tmpdir(), "kore-release-guard-"));
  const bin = join(dir, "bin");
  const calls = join(dir, "calls.log");
  const tagRuns = join(dir, "tag-runs.txt");
  const overlay = join(dir, "environment.yaml");
  mkdirSync(bin);
  writeFileSync(
    tagRuns,
    runs.map(({ tag, state = "success" }) => `${tag} ${state}\n`).join(""),
  );
  writeFileSync(
    overlay,
    JSON.stringify({
      features: flag === undefined ? {} : { "release-tag-guard": flag },
    }),
  );
  writeFileSync(join(bin, "gh"), fakeGh, { mode: 0o755 });
  return {
    run() {
      const before = dispatchedRefs(calls).length;
      const run = spawnSync("bash", [releaseGuardScript], {
        encoding: "utf8",
        cwd: root,
        env: {
          ...gitEnvironment,
          PATH: `${bin}:${process.env.PATH}`,
          GH_TOKEN: "token",
          GITHUB_REPOSITORY: "corekraft/kore",
          RELEASE_TAG_GUARD_OVERLAY: useRepoOverlay ? undefined : overlay,
          CALLS: calls,
          TAG_RUNS: tagRuns,
          FAKE_REFS: refs.map((tag) => `refs/tags/${tag}`).join("\n"),
          FAKE_DISPATCH_FAILS: dispatchFails ? "1" : "",
        },
      });
      return {
        status: run.status,
        stdout: run.stdout,
        stderr: run.stderr,
        dispatched: dispatchedRefs(calls).slice(before),
      };
    },
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
}

function withReleaseGuard(options, use) {
  const guard = releaseGuardSandbox(options);
  try {
    return use(guard);
  } finally {
    guard.dispose();
  }
}

test("the guard always prints one line naming the newest tag with no run, dispatches it only when the flag is true, and a second guard run prints none", () => {
  withReleaseGuard({ refs: ["v0.9.0"], flag: false }, (guard) => {
    const off = guard.run();
    assert.equal(off.stdout, "would dispatch: v0.9.0\n", off.stderr);
    assert.deepEqual(off.dispatched, []);
  });
  withReleaseGuard({ refs: ["v0.9.0"], flag: true }, (guard) => {
    const first = guard.run();
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout, "would dispatch: v0.9.0\n");
    assert.deepEqual(first.dispatched, ["refs/tags/v0.9.0"]);
    const second = guard.run();
    assert.equal(second.stdout, "would dispatch: none\n");
    assert.deepEqual(second.dispatched, []);
  });
});

test("the repository's vps overlay holds the flag false, and a missing flag reads as off, so the guard dispatches nothing", () => {
  withReleaseGuard({ refs: ["v0.9.0"], useRepoOverlay: true }, (guard) => {
    const result = guard.run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "would dispatch: v0.9.0\n");
    assert.deepEqual(result.dispatched, []);
  });
  withReleaseGuard({ refs: ["v0.9.0"] }, (guard) => {
    assert.deepEqual(guard.run().dispatched, []);
  });
});

test("a release tag with a run in any state gets no dispatch, so the guard never retries a failed run", () => {
  for (const state of ["success", "in_progress", "failure"]) {
    withReleaseGuard(
      { refs: ["v0.9.0"], runs: [{ tag: "v0.9.0", state }], flag: true },
      (guard) => {
        const result = guard.run();
        assert.equal(result.stdout, "would dispatch: none\n", state);
        assert.deepEqual(result.dispatched, [], state);
      },
    );
  }
});

test("the guard names only release tags, the newest five by version, and the newest of those with no run", () => {
  const cases = [
    [
      ["v0.10.0", "v0.11.0", "v0.9.0", "v0.8.0"],
      ["v0.11.0", "v0.9.0"],
      "v0.10.0",
    ],
    [
      ["v0.5.0", "v0.6.0", "v0.7.0", "v0.8.0", "v0.9.0", "v0.10.0", "v0.11.0"],
      ["v0.11.0", "v0.10.0", "v0.9.0", "v0.8.0", "v0.7.0"],
      "none",
    ],
    [["v0.12.0-rc.1", "v1.0", "vnext", "v0.12.0"], [], "v0.12.0"],
  ];
  for (const [refs, runs, named] of cases) {
    withReleaseGuard(
      { refs, runs: runs.map((tag) => ({ tag })), flag: true },
      (guard) => {
        const result = guard.run();
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout, `would dispatch: ${named}\n`);
        assert.deepEqual(
          result.dispatched,
          named === "none" ? [] : [`refs/tags/${named}`],
        );
      },
    );
  }
});

test("a failed dispatch fails the guard and names the tag and the command that starts its run by hand", () => {
  withReleaseGuard(
    { refs: ["v0.9.0"], flag: true, dispatchFails: true },
    (guard) => {
      const result = guard.run();
      assert.notEqual(result.status, 0);
      assert.match(
        result.stderr,
        /tag v0\.9\.0\. Start it by hand with: gh workflow run release\.yaml --ref refs\/tags\/v0\.9\.0/,
      );
    },
  );
});

test("release-tag-guard is false in the local, vps and managed-example overlays, and no other overlay declares it", () => {
  const overlay = (name) =>
    readFileSync(
      join(root, "infra", "environments", name, "environment.yaml"),
      "utf8",
    );
  for (const name of ["local", "vps", "managed-example"]) {
    assert.match(overlay(name), /"release-tag-guard": false,/, name);
  }
  for (const name of ["nonprod", "prod"]) {
    assert.doesNotMatch(overlay(name), /release-tag-guard/, name);
  }
});

const jobsOf = (text) => {
  const body = text.slice(text.indexOf("\njobs:\n") + 1);
  return [
    ...body.matchAll(
      /^ {2}([\w-]+):\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/gm,
    ),
  ].map(([, name, text]) => ({ name, text }));
};

const gateOpens = (gate, { event, ref, refType }) =>
  new Function(
    `return (${gate
      .replace(/github\.event_name/g, JSON.stringify(event))
      .replace(/github\.ref_type/g, JSON.stringify(refType))
      .replace(/github\.ref/g, JSON.stringify(ref))
      .replace(/'/g, '"')});`,
  )();

const scheduled = {
  event: "schedule",
  ref: "refs/heads/main",
  refType: "branch",
};

function jobStarts(name, jobs, scope) {
  const job = jobs.get(name);
  const need = job.text.match(/^ {4}needs: ([\w-]+)$/m)?.[1];
  if (need !== undefined && !jobStarts(need, jobs, scope)) {
    return false;
  }
  const gate = job.text.match(/^ {4}if: (.+)$/m)?.[1];
  return gate === undefined || gateOpens(gate, scope);
}

function someStepRuns(job, scope) {
  return job.text
    .split(/^ {6}- /m)
    .slice(1)
    .some((step) => {
      const gate = step.match(/^ {8}if: (.+)$/m)?.[1];
      return gate === undefined || gateOpens(gate, scope);
    });
}

test("the release workflow adds a 15-minute schedule and keeps its push and dispatch triggers", () => {
  assert.match(
    release(),
    /^on:\n {2}push:\n {4}branches: \[main\]\n {4}tags: \["v\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+"\]\n {2}schedule:\n {4}- cron: "\*\/15 \* \* \* \*"\n {2}workflow_dispatch:\n\n/m,
  );
});

test("on a schedule, only the guard job runs a step, because every other job is skipped or runs no step", () => {
  const jobs = new Map(jobsOf(release()).map((job) => [job.name, job]));
  for (const job of jobs.values()) {
    if (job.name === "guard") {
      continue;
    }
    assert.equal(
      jobStarts(job.name, jobs, scheduled) && someStepRuns(job, scheduled),
      false,
      `job ${job.name} runs a step on a schedule event`,
    );
  }
});

test("the guard job runs on a schedule and on a push to main, checks out the repository without credentials, holds actions write and contents read only, and queues in a group that never cancels", () => {
  const guard = jobsOf(release()).find((job) => job.name === "guard");
  const gate = guard.text.match(/^ {4}if: (.+)$/m)[1];
  assert.equal(gateOpens(gate, scheduled), true);
  assert.equal(
    gateOpens(gate, {
      event: "push",
      ref: "refs/heads/main",
      refType: "branch",
    }),
    true,
  );
  assert.equal(
    gateOpens(gate, { event: "push", ref: "refs/tags/v0.9.0", refType: "tag" }),
    false,
  );
  assert.match(
    guard.text,
    /^ {4}permissions:\n {6}actions: write\n {6}contents: read\n/m,
  );
  assert.match(
    guard.text,
    /^ {4}concurrency:\n {6}group: release-tag-guard\n {6}cancel-in-progress: false\n {6}queue: max\n/m,
  );
  assert.match(
    guard.text,
    /^ {6}- uses: actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n {8}with:\n {10}persist-credentials: false\n/m,
  );
  assert.match(
    guard.text,
    /^ {8}run: \.github\/scripts\/release-tag-guard\.sh\n/m,
  );
});

test("each release job that all commits share a group for keeps the pending request of each commit", () => {
  for (const [name, group] of [
    ["release-please", "release-please"],
    ["guard", "release-tag-guard"],
    ["release-checks", "release-checks"],
  ]) {
    const block = jobText(name).match(/^ {4}concurrency:\n((?: {6}.*\n)+)/m)[1];
    assert.equal(
      block,
      `      group: ${group}\n      cancel-in-progress: false\n      queue: max\n`,
    );
  }
});

test("the dispatch job keeps its gate and its tag dispatch, so the guard adds nothing to it", () => {
  const job = jobText("dispatch");
  assert.match(
    job,
    /^ {4}if: \$\{\{ !cancelled\(\) && needs\.release-please\.outputs\.release_created == 'true' \}\}\n/m,
  );
  assert.match(
    job,
    /^ {8}run: gh workflow run release\.yaml --ref "refs\/tags\/\$TAG"\n/m,
  );
});
