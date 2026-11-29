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
const check = () => readFileSync(join(workflows, "check.yml"), "utf8");

test("every third-party action is pinned by full commit SHA with a release tag comment", () => {
  const files = readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f));
  assert.ok(files.length > 0);
  for (const file of files) {
    const uses = readFileSync(join(workflows, file), "utf8")
      .split("\n")
      .filter((line) => /^\s*-?\s*uses:/.test(line));
    for (const line of uses) {
      assert.match(
        line,
        /uses: [^@\s]+@[0-9a-f]{40} # v\d+\.\d+\.\d+\s*$/,
        `${file}: ${line.trim()}`,
      );
    }
  }
});

test("the workflow runs on pull requests and pushes to main only", () => {
  const text = check();
  assert.match(
    text,
    /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/m,
  );
});

test("the workflow is read-only and uses no secrets", () => {
  const text = check();
  assert.match(text, /^permissions:\n {2}contents: read\n/m);
  assert.doesNotMatch(text, /secrets\./);
});

// Each job of a workflow, by name, as the text under its `  <name>:` line.
const workflowJobs = (file) => {
  const text = readFileSync(join(workflows, file), "utf8");
  const body = text.slice(text.indexOf("\njobs:\n") + "\njobs:\n".length);
  return new Map(
    body
      .split(/^ {2}(?=[\w-]+:\n)/m)
      .filter((part) => part.trim() !== "")
      .map((part) => [part.slice(0, part.indexOf(":")), part]),
  );
};
const runsOf = (job) => [...job.matchAll(/^\s+run: (.+)$/gm)].map((m) => m[1]);
const misePath = join(root, ".mise.toml");
const taskRun = (task) =>
  new RegExp(`^\\[tasks\\.${task}\\]\\n(?:.*\\n)*?run = (.+)$`, "m").exec(
    readFileSync(misePath, "utf8"),
  )?.[1];
const setup = [
  "npm ci --prefix tools/kore",
  "npm ci --prefix tools/harness",
  "mise run harness-build",
];

test("check runs every check the commit and stop hooks run, split into parallel jobs", () => {
  const jobs = workflowJobs("check.yml");
  assert.deepEqual(
    [...jobs.keys()],
    ["unit-kore", "unit-harness", "static-checks", "check", "scan"],
  );
  assert.deepEqual(runsOf(jobs.get("unit-kore")), [
    ...setup,
    "mise run test-kore",
  ]);
  assert.deepEqual(runsOf(jobs.get("unit-harness")), [
    ...setup,
    "mise run harness-test",
  ]);
  assert.deepEqual(runsOf(jobs.get("static-checks")), [
    ...setup,
    "npm --prefix tools/kore run check",
    "mise run test-hooks",
    "mise run harness-check",
    "mise run test-opa",
    "mise run test-gatekeeper",
    "mise run test-promtool",
    "mise run validate",
    "mise run validate-tofu",
    "mise run kb-check -- --strict",
  ]);
  assert.deepEqual(runsOf(jobs.get("scan")), ["mise run scan"]);
  // No split job waits on another, so the slowest one sets the check's time.
  for (const name of ["unit-kore", "unit-harness", "static-checks", "scan"]) {
    assert.doesNotMatch(jobs.get(name), /^ {4}needs:/m, name);
  }
});

test("the two unit jobs together run exactly what mise run test runs", () => {
  assert.equal(
    taskRun("test"),
    `${taskRun("test-kore").slice(0, -1)} && ${taskRun("harness-test").slice(1)}`,
  );
});

test("the unit jobs run four vitest workers, since a CI runner has four cores and no cluster", () => {
  const jobs = workflowJobs("check.yml");
  for (const name of ["unit-kore", "unit-harness"]) {
    assert.match(jobs.get(name), /^ {6}KORE_TEST_WORKERS: "4"$/m, name);
  }
});

test("test-hooks leaves kb-check to the strict run in check", () => {
  assert.doesNotMatch(taskRun("test-hooks") ?? "", /kb-check/);
  assert.match(taskRun("test-hooks") ?? "", /hook skill-links --strict/);
});

test("mise installs only the tools each job needs", () => {
  const jobs = workflowJobs("check.yml");
  for (const name of ["unit-kore", "unit-harness"]) {
    assert.match(jobs.get(name), /install_args: node npm$/m, name);
  }
  assert.match(
    jobs.get("static-checks"),
    /install_args: node npm opa gator helm promtool opentofu$/m,
  );
  assert.match(
    jobs.get("scan"),
    /install_args: trufflehog osv-scanner semgrep actionlint zizmor hadolint$/m,
  );
  assert.doesNotMatch(jobs.get("check"), /mise-action|actions\/checkout/);
});

test("the workflow never calls a model", () => {
  assert.doesNotMatch(check(), /\bclaude\b|eval-harness|ANTHROPIC/i);
});

test("mise tasks cannot install tools beyond the ones each job installed", () => {
  const jobs = [...workflowJobs("check.yml").values()].filter((job) =>
    job.includes("jdx/mise-action@"),
  );
  assert.equal(jobs.length, 4);
  for (const job of jobs) {
    assert.match(
      job,
      /^ {4}env:\n(?: {6}.+\n)*? {6}MISE_TASK_RUN_AUTO_INSTALL: "false"\n/m,
    );
  }
});

// The required checks `check` and `integration` are aggregators: always
// reported, green only when every job they need passed or was skipped by a
// path filter, so a split job's failure or cancellation fails the check.
const aggregators = [
  {
    file: "check.yml",
    name: "check",
    needs: ["unit-kore", "unit-harness", "static-checks"],
  },
  {
    file: "integration.yml",
    name: "integration",
    needs: ["changes", "integration-kore", "integration-harness"],
  },
];

const gate = ({ file, name, needs }, results) => {
  const job = workflowJobs(file).get(name);
  const script = (
    /^ {8}run: \|\n((?: {10}.*\n)+)/m.exec(job)?.[1] ?? ""
  ).replace(/^ {10}/gm, "");
  assert.notEqual(script, "", `${name} has a run script`);
  const NEEDS = JSON.stringify(
    Object.fromEntries(
      needs.map((need, i) => [need, { result: results[i], outputs: {} }]),
    ),
  );
  // GitHub runs a bash step as `bash --noprofile --norc -eo pipefail`. The step
  // gets only PATH and the results, so no GIT_DIR from a hook reaches it (#368).
  return spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", script],
    {
      env: { PATH: process.env.PATH, NEEDS },
      encoding: "utf8",
    },
  );
};

for (const aggregator of aggregators) {
  const { file, name, needs } = aggregator;

  test(`${file}: ${name} needs every split job and is always reported`, () => {
    const job = workflowJobs(file).get(name);
    assert.ok(job, `${file} has a job named exactly ${name}`);
    assert.match(
      job,
      new RegExp(`^ {4}needs: \\[${needs.join(", ")}\\]$`, "m"),
    );
    assert.match(job, /^ {4}if: always\(\)$/m);
    assert.match(job, /^ {4}permissions:\n {6}contents: read$/m);
    assert.match(job, /^ {10}NEEDS: \$\{\{ toJSON\(needs\) \}\}$/m);
    // The results reach the script through the environment, never the script text.
    assert.doesNotMatch(job.slice(job.indexOf("run: |")), /\$\{\{/);
  });

  test(`${file}: ${name} passes when every job it needs succeeded or was skipped by the path filter`, () => {
    for (const results of [
      needs.map(() => "success"),
      needs.map((_, i) => (i === 0 ? "success" : "skipped")),
    ]) {
      const run = gate(aggregator, results);
      assert.equal(
        run.status,
        0,
        `${results.join(" ")}: ${run.stdout}${run.stderr}`,
      );
    }
  });

  test(`${file}: ${name} fails, naming the job, when a job it needs failed or was cancelled`, () => {
    for (const bad of ["failure", "cancelled"]) {
      for (const at of needs.keys()) {
        const results = needs.map((_, i) => (i === at ? bad : "success"));
        const run = gate(aggregator, results);
        assert.equal(run.status, 1, results.join(" "));
        assert.match(
          `${run.stdout}${run.stderr}`,
          new RegExp(`${needs[at]}: ${bad}`),
        );
      }
    }
  });
}

test("checkout fetches full history, so kb-check's stale-document dates are real", () => {
  assert.match(check(), /^\s+fetch-depth: 0\s*$/m);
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

test("the release workflow runs on main pushes, version tags, and dispatch only", () => {
  const text = release();
  assert.match(
    text,
    /^on:\n {2}push:\n {4}branches: \[main\]\n {4}tags: \["v\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+"\]\n {2}workflow_dispatch:\n\n/m,
  );
  assert.doesNotMatch(text, /pull_request|schedule:|workflow_run/);
});

test("release-please is pinned, reads its config files, and tags vX.Y.Z", () => {
  const job = jobText("release-please");
  assert.match(
    job,
    /uses: googleapis\/release-please-action@[0-9a-f]{40} # v\d+\.\d+\.\d+/,
  );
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
  // With no prior release, release-please ignores bump-minor-pre-major and
  // would cut 1.0.0; the first release must be 0.1.0.
  assert.equal(config.packages["."]["initial-version"], "0.1.0");
  // release-please owns the manifest and bumps it in every release PR, so
  // assert its shape, never a fixed version.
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
    /if: needs\.release-please\.outputs\.release_created == 'true'/,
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
  assert.match(text, /upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+/);
  assert.doesNotMatch(text, /secrets\.(?!GITHUB_TOKEN)/);
});

test("the release workflow checks out without credentials and installs only the signing tools", () => {
  // Each job is checked by name: the integration gate (#404) is a third job that
  // checks out without credentials too, so a total count would be stale.
  for (const name of ["release", "mirror", "integration"]) {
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
  // The integration job installs what the tier runs, as integration.yml does.
  assert.match(
    jobText("integration"),
    /install_args: node npm opa gator helm promtool opentofu$/m,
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
  // The registry for mirrored images is named once, apart from the app image.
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
  // Both lists feed one loop, and a repeated mirror name would overwrite a copy.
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
    /cosign verify \\\n\s+--certificate-identity "\$upstream_identity"/,
    /link-mirror-package\.sh "\$MIRROR\/\$name"/,
    /crane copy "\$ref" "\$MIRROR\/\$name:\$TAG"/,
    /cosign sign --yes "\$MIRROR\/\$name@\$digest"/,
    /cosign verify \\\n\s+--certificate-identity "\$IDENTITY"/,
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
  // GHCR lets the repository's GITHUB_TOKEN create only packages linked to it;
  // a plain crane copy has no source label, so the first push is denied.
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
  // Idempotent: an existing kore-link tag is left alone.
  assert.match(script, /crane\[@\]\}" digest "\$repo:kore-link"/);
  assert.doesNotMatch(script, /cosign/);
  const job = jobText("mirror");
  assert.match(job, /\.github\/scripts\/link-mirror-package\.sh/);
  assert.doesNotMatch(job, /cosign[^\n]*kore-link|kore-link[^\n]*cosign/);
  // The copy stays a bit-identical copy: no annotation or mutation of it.
  assert.doesNotMatch(job, /crane mutate|crane append/);
  assert.match(job, /\$copied" != "\$digest"/);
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
  assert.match(job, /upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+/);
  assert.match(job, /name: platform-images\.lock\.json/);
  assert.match(job, /if-no-files-found: error/);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
});

test("the released image names its public source repository so GHCR links and publishes it", () => {
  // Without this label GHCR creates an unlinked private package, which the
  // organization does not allow, and the push is denied.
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
  // The lock is evidence, not authority: it names digests that admission still
  // verifies by signature. So the upload job needs only contents: write, never
  // the id-token or packages scopes of the signing jobs (ADR 0044).
  const job = jobText("attach-lock");
  assert.match(job, /^ {4}needs: mirror$/m);
  assert.match(job, /^ {4}if: github\.ref_type == 'tag'$/m);
  assert.match(job, /^ {6}contents: write$/m);
  assert.doesNotMatch(job, /id-token|packages:|actions: write|pull-requests/);
  assert.match(job, /download-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+/);
  assert.match(job, /name: platform-images\.lock\.json/);
  assert.match(job, /gh release upload "\$TAG" platform-images\.lock\.json/);
  // A rerun may repeat an identical upload, never replace a published lock.
  assert.match(job, /cmp /);
  assert.doesNotMatch(job, /--clobber/);
  assert.doesNotMatch(job, /actions\/checkout|cosign|crane|mise/);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
  assert.doesNotMatch(job, /\$\{\{[^}]*\}\}[^\n]*gh release/);
});

// The nightly failure issue (#419, ADR 0044): one issue per red integration run,
// updated not duplicated while red, closed by the first green run.
const nightlyFailureJob = () => {
  const text = readFileSync(join(workflows, "nightly.yml"), "utf8");
  const match = text.match(
    /^ {2}failure-issue:\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/m,
  );
  assert.ok(match, "job failure-issue exists in nightly.yml");
  return match[1] ?? "";
};

test("the failure-issue job waits for the integration job and runs only on the scheduled main run", () => {
  const job = nightlyFailureJob();
  assert.match(job, /^ {4}needs: integration$/m);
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
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  ]);
  assert.match(job, /^ {10}persist-credentials: false$/m);
  assert.doesNotMatch(job, /^ {10}ref:/m);
  assert.doesNotMatch(job, /secrets\.(?!GITHUB_TOKEN)/);
  assert.match(job, /^ {6}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
});

test("the failure-issue job runs its script, fed the integration result", () => {
  const job = nightlyFailureJob();
  assert.match(
    job,
    /^ {6}INTEGRATION_RESULT: \$\{\{ needs\.integration\.result \}\}$/m,
  );
  assert.match(job, /^ {8}run: \.github\/scripts\/nightly-failure-issue\.sh$/m);
});

const failureScript = join(
  root,
  ".github",
  "scripts",
  "nightly-failure-issue.sh",
);
const issueTitle = "Nightly integration tier is red";
const runUrl = "https://github.com/corekraft/kore/actions/runs/42";
const failingLog = [
  "integration\tRun the integration tier\t2026-11-13T03:20:00Z \t FAIL  tools/harness/integration/a.spec.ts > suite > first",
  "integration\tRun the integration tier\t2026-11-13T03:20:01Z \t FAIL  tools/harness/integration/b.spec.ts > second",
  "integration\tRun the integration tier\t2026-11-13T03:20:02Z \t ✓ tools/harness/integration/c.spec.ts > fine",
  "",
].join("\n");

/**
 * Runs the failure script with a fake `gh` that records each call and models
 * GitHub: a run's log is refused while the run is in progress (the job that
 * asks is part of that run), so only `run view --job <id>` returns a log.
 */
function runFailureScript({
  result,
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
  `The nightly integration tier failed in run 42: ${runUrl}`,
  "",
  "Failing tests:",
  "```text",
  "tools/harness/integration/a.spec.ts > suite > first",
  "tools/harness/integration/b.spec.ts > second",
  "```",
  "",
  "Updated by each red nightly run; closed by the first green one.",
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

test("a red run with an open failure issue updates that issue and opens no other", () => {
  const run = runFailureScript({ result: "failure", open: "7" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "run view --job 99 --repo corekraft/kore --log-failed",
    `issue edit 7 --repo corekraft/kore --body-file ${run.tempDir}/nightly-failure-body.md`,
  ]);
  assert.equal(run.body, redBody);
});

test("a green integration run closes the open failure issue and opens nothing", () => {
  const run = runFailureScript({ result: "success", open: "7" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.made, [
    "issue close 7 --repo corekraft/kore --reason completed --comment The nightly integration tier is green in run 42: https://github.com/corekraft/kore/actions/runs/42",
  ]);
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
      `The nightly integration tier failed in run 42: ${runUrl}`,
      "",
      "Failing tests:",
      "No failing test is named in the log; open the run.",
      "",
      "Updated by each red nightly run; closed by the first green one.",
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
    `The nightly integration tier failed in run 42: ${runUrl}`,
    "",
    "Failing tests:",
    ...names,
    "",
    "Updated by each red nightly run; closed by the first green one.",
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

/** Whether the workflow's failure-issue gate runs for this event and ref (test-only evaluation of the exact expression). */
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
