import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";

interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, string>;
}

interface Job {
  needs?: string;
  if?: string;
  outputs?: Record<string, string>;
  steps?: Step[];
}

const workflowFile = fileURLToPath(
  new URL("../../../../.github/workflows/release.yaml", import.meta.url),
);
const jobs = (
  parse(readFileSync(workflowFile, "utf8")) as { jobs: Record<string, Job> }
).jobs;

const releaseSteps = jobs.release?.steps ?? [];
const collect = releaseSteps.find(
  (step) => step.name === "Collect the image scan database records",
);
const upload = releaseSteps.find(
  (step) =>
    step.uses?.startsWith("actions/upload-artifact") &&
    step.with?.name?.startsWith("image-scan-database"),
);
const attach = jobs["attach-scan-database"];
const download = attach?.steps?.find((step) =>
  step.uses?.startsWith("actions/download-artifact"),
);

test("collects the image scan database records even when the release stops", () => {
  expect(collect?.if).toBe("always()");
});

test("uploads the records as an artifact, even when the release stops", () => {
  expect(upload?.if).toBe("always()");
});

test("passes the records to the attach job as an artifact, not as a job output", () => {
  expect(jobs.release?.outputs).toBeUndefined();
});

test("attaches the records in a job of its own that runs after a stopped release", () => {
  expect(attach?.needs).toBe("release");
  expect(attach?.if).toBe("always() && github.ref_type == 'tag'");
});

test("downloads the same artifact that the release job uploads", () => {
  expect(upload).toBeDefined();
  expect(download).toBeDefined();
  expect(download?.with?.name).toBe(upload?.with?.name);
});

test("leaves the record out of the template lock attach job", () => {
  const templateLock = jobs["attach-template-lock"]?.steps ?? [];
  expect(templateLock.some((step) => step.name?.includes("image scan"))).toBe(
    false,
  );
});
