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

test("adds each scanner directory to the PATH without echoing a command substitution", () => {
  expect(install?.run).not.toContain('echo "$(dirname');
  expect(install?.run).toContain('dirname "$syft_binary" >> "$GITHUB_PATH"');
});

test("lets a failed Syft or Grype install stop no release", () => {
  expect(install).toBeDefined();
  expect(install?.["continue-on-error"]).toBe(true);
});

const kotlinBffStep = releaseSteps.find(
  (step) =>
    step.name === "Build, push, sign and verify the Kotlin BFF template image",
);
const kotlinBffLines = (kotlinBffStep?.run ?? "")
  .split("\n")
  .map((line) => line.trim());

test("publishes the Kotlin BFF image with the same Gradle command as main", () => {
  expect(kotlinBffLines).toContain(
    'mise exec -- gradle --no-daemon jib --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
});

test("reads the Kotlin BFF digest from the file that the publish writes, as main does", () => {
  expect(kotlinBffLines).toContain(
    'BFF_TEMPLATE_DIGEST="$(cat build/jib-image.digest)"',
  );
});

test("scans a local tar copy of the Kotlin BFF image, not the published one", () => {
  expect(kotlinBffLines).toContain(
    'mise exec -- gradle --no-daemon stageExtras jibBuildTar --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  expect(
    kotlinBffLines.some((line) =>
      line.startsWith("docker load --input build/jib-image.tar"),
    ),
  ).toBe(true);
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
