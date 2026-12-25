import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";

interface Step {
  name?: string;
  run?: string;
  "continue-on-error"?: boolean;
}

const workflowFile = fileURLToPath(
  new URL("../../../../.github/workflows/release.yaml", import.meta.url),
);
const workflow = parse(readFileSync(workflowFile, "utf8")) as {
  jobs: Record<string, { steps?: Step[] }>;
};
const releaseSteps = workflow.jobs.release?.steps ?? [];
const install = releaseSteps.find(
  (step) => step.name === "Install the pinned Syft and Grype",
);

test("installs Syft and Grype as the pinned mise tools, with no download in the workflow", () => {
  expect(install?.run).toContain("mise install syft grype");
  expect(
    releaseSteps.some((step) => step.run?.includes("releases/download")),
  ).toBe(false);
});

test("lets a failed Syft or Grype install stop no release", () => {
  expect(install).toBeDefined();
  expect(install?.["continue-on-error"]).toBe(true);
});

test("lets a failed image scan build stop no release", () => {
  const build = releaseSteps.find(
    (step) => step.name === "Build the image scan",
  );
  expect(build?.["continue-on-error"]).toBe(true);
});

test("makes each image scan warn instead of stopping the release", () => {
  const scanCalls = releaseSteps
    .flatMap((step) => (step.run ?? "").split("\n"))
    .filter((line) => line.includes("image-scan-run.js"));
  expect(scanCalls).toHaveLength(8);
  for (const call of scanCalls) {
    expect(call).toContain("|| echo '::warning::");
  }
});
