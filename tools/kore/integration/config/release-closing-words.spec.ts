import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRepoFile(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function releasePleaseSteps(): Promise<string[]> {
  const workflow = await readRepoFile(".github/workflows/release.yaml");
  const job = workflow
    .split("\n  release-please:\n")[1]
    ?.split("\n  dispatch:\n")[0];
  return (job ?? "").split(/\n {6}- /).slice(1);
}

test("the closing-words step runs after the release-please step, even after a failed one", async () => {
  const steps = await releasePleaseSteps();
  const release = steps.findIndex((s) => s.includes("release-please-action@"));
  const closing = steps.findIndex((s) => s.includes("release-closing-words"));
  assert.ok(closing > release, "after the release-please step");
  assert.ok(
    steps[closing]?.includes("\n        if: always()\n"),
    "even after a failed run",
  );
});

test("the closing-words step reads the job token and no other secret", async () => {
  const steps = await releasePleaseSteps();
  const step = steps.find((s) => s.includes("release-closing-words")) ?? "";
  assert.ok(step.includes("GH_TOKEN: ${{ github.token }}"), "the job token");
  assert.ok(
    step.includes('MISE_TASK_RUN_AUTO_INSTALL: "false"'),
    "no tool install",
  );
  assert.ok(!step.includes("secrets."), "no other secret");
});

test("mise installs node before the task runs, and the task runs the closing-words module", async () => {
  const steps = await releasePleaseSteps();
  const setup = steps.findIndex((s) => s.includes("jdx/mise-action@"));
  const closing = steps.findIndex((s) => s.includes("release-closing-words"));
  assert.ok(setup >= 0 && setup < closing, "mise is set up first");
  assert.ok(
    steps[setup]?.includes("install_args: node\n"),
    "mise installs node",
  );
  const mise = await readRepoFile(".mise.toml");
  assert.ok(
    mise.includes(
      'run = "node tools/harness/src/judge/release-closing-words-main.ts"',
    ),
  );
});

async function dispatchJob(): Promise<string> {
  const workflow = await readRepoFile(".github/workflows/release.yaml");
  return workflow.split("\n  dispatch:\n")[1]?.split("\n  guard:\n")[0] ?? "";
}

test("the dispatch job runs after a failed release-please job, when that job created a release", async () => {
  const dispatch = await dispatchJob();
  assert.ok(
    dispatch.includes(
      "\n    if: ${{ !cancelled() && needs.release-please.outputs.release_created == 'true' }}\n",
    ),
    "a failed closing-words step does not hold up the new tag",
  );
});

test("the release-please job keeps the outputs of its release step, which runs before the closing-words step", async () => {
  const workflow = await readRepoFile(".github/workflows/release.yaml");
  assert.ok(
    workflow.includes(
      "    outputs:\n      release_created: ${{ steps.release.outputs.release_created }}\n      tag_name: ${{ steps.release.outputs.tag_name }}\n",
    ),
  );
});

test("the closing-words step does not continue on error, so the release-please job stays red when it fails", async () => {
  const steps = await releasePleaseSteps();
  const step = steps.find((s) => s.includes("release-closing-words")) ?? "";
  assert.ok(!step.includes("continue-on-error"));
});

test("no job needs the dispatch job, so its result reaches no other job", async () => {
  const workflow = await readRepoFile(".github/workflows/release.yaml");
  assert.ok(!/\bneeds:[^\n]*\bdispatch\b/.test(workflow));
  assert.ok(!/^\s+- dispatch\s*$/m.test(workflow));
});

test("the release-please job keeps its three permissions, so the step adds no right", async () => {
  const workflow = await readRepoFile(".github/workflows/release.yaml");
  assert.ok(
    workflow.includes(
      "    permissions:\n      contents: write\n      issues: write\n      pull-requests: write\n    outputs:\n",
    ),
  );
});

test("the closing-words step gets the release pull request only when release-please wrote one in this run", async () => {
  const [step] = (await releasePleaseSteps()).filter((s) =>
    s.includes("release-closing-words"),
  );
  assert.ok(
    step?.includes(
      "RELEASE_PR: ${{ steps.release.outputs.prs_created == 'true' && steps.release.outputs.pr || '' }}",
    ),
    "RELEASE_PR is the pr output of the release step, empty when prs_created is not true",
  );
});
