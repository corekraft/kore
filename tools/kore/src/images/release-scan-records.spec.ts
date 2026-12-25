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
  (step) => step.name === "Upload the image scan database records",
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

test("passes the records to the attach job as an artifact, and only the artifact name as a job output", () => {
  expect(Object.keys(jobs.release?.outputs ?? {})).toEqual(["scan_record"]);
  expect(upload?.with?.name).toBe("${{ steps.record.outputs.name }}");
});

test("attaches the records in a job of its own that runs after a stopped release", () => {
  expect(attach?.needs).toBe("release");
  expect(attach?.if).toBe("always() && github.ref_type == 'tag'");
});

test("downloads the artifact that the release job names in its output, so a re-run of this job finds it", () => {
  expect(download).toBeDefined();
  expect(download?.with?.name).toBe("${{ needs.release.outputs.scan_record }}");
});

test("leaves the record out of the template lock attach job", () => {
  const templateLock = jobs["attach-template-lock"]?.steps ?? [];
  expect(templateLock.some((step) => step.name?.includes("image scan"))).toBe(
    false,
  );
});
