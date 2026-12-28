import assert from "node:assert/strict";
import { test } from "vitest";
import {
  BUILD,
  JOB,
  jobText,
  releaseWorkflow,
  stepPosition,
  steps,
} from "./secrets-api-image-support.js";

const MOVED_STEPS = [
  "Set the scan folder for every later step",
  "Refuse a release that already holds the lock file",
  "Download the scanned image files from the build job",
  "Refuse a registry tag that names another digest, or gives no clear answer",
  "Refuse an image file that the scan did not pass",
  "Push each scanned image file with crane",
  "Sign each digest",
  "Verify each signature against the exact identity",
  "Write the image lock, with one entry for each image",
  "Verify every lock entry",
];

function jobsNeeding(workflow: string, name: string): string[] {
  return workflow.split(/^(?= {2}[a-z][a-z-]*:\n)/m).flatMap((block) => {
    const job = /^ {2}([a-z][a-z-]*):\n/.exec(block)?.[1] ?? "";
    const needs = /^ {4}needs: (.+)$/m.exec(block)?.[1] ?? "";
    return needs.split(/[[\], ]+/).includes(name) ? [job] : [];
  });
}

test("the release job keeps its condition, so the image steps run only for a release tag", async () => {
  const release = jobText(await releaseWorkflow(), JOB);
  const conditions = [...release.matchAll(/^ {4}if: (.*)$/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(conditions, ["github.ref_type == 'tag'"]);
});

test("the release job needs the build job, and no other job needs the build job", async () => {
  const workflow = await releaseWorkflow();
  assert.match(
    jobText(workflow, JOB),
    /^ {4}needs: build-secrets-api-image$/m,
  );
  assert.deepEqual(jobsNeeding(workflow, BUILD), [JOB]);
});

test("each moved step comes after the last upload of the other images, and so does the secrets API lock upload", async () => {
  const release = jobText(await releaseWorkflow(), JOB);
  const list = steps(release);
  const otherUploads = list.flatMap((step, index) =>
    /uses: actions\/upload-artifact/.test(step) &&
    !/secrets-api-image\.lock\.json/.test(step)
      ? [index]
      : [],
  );
  assert.ok(otherUploads.length > 0, "the release job uploads the other images");
  const lastOther = Math.max(...otherUploads);
  for (const name of MOVED_STEPS) {
    const position = stepPosition(release, name);
    assert.ok(position >= 0, `the release job has the step ${name}`);
    assert.ok(
      position > lastOther,
      `the step ${name} comes after the last upload of another image`,
    );
  }
  const upload = list.findIndex((step) =>
    /name: secrets-api-image\.lock\.json$/m.test(step),
  );
  assert.ok(upload > lastOther, "the secrets API lock upload comes after the last upload of another image");
});
