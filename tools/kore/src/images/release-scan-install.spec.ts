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
  (step) =>
    step.name === "Install the pinned Node, Syft and Grype for the image scans",
);

test("installs Node, Syft and Grype as the pinned mise tools, with no download in the workflow", () => {
  expect(install?.run).toContain("mise install node syft grype");
  expect(
    releaseSteps.some((step) => step.run?.includes("releases/download")),
  ).toBe(false);
});

test("adds each scanner and Node directory to the PATH with one grouped redirect, and no echo of a command substitution", () => {
  expect(install?.run).not.toContain('echo "$(dirname');
  expect(install?.run).not.toContain('>> "$GITHUB_PATH"\ndirname');
  expect(install?.run).toContain(
    '{ dirname "$node_binary"; dirname "$syft_binary"; dirname "$grype_binary"; } >> "$GITHUB_PATH"',
  );
});

test("lets a failed Node, Syft or Grype install stop no release", () => {
  expect(install).toBeDefined();
  expect(install?.["continue-on-error"]).toBe(true);
});

test("runs no npm install or build in the release job, which holds the signing identity", () => {
  for (const step of releaseSteps) {
    expect(step.run ?? "").not.toMatch(/npm ci|npm run build|npm --prefix/);
    expect(step.run ?? "").not.toContain("tools/kore/dist/");
  }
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
  const copyStep = releaseSteps.find(
    (step) => step.name === "Scan a local copy of the Kotlin BFF image",
  );
  expect(copyStep?.run).toContain(
    'mise exec -- gradle --no-daemon stageExtras jibBuildTar --image="$BFF_TEMPLATE_IMAGE:$TAG" && docker load --input build/jib-image.tar',
  );
  expect(kotlinBffStep?.run).not.toContain("stageExtras");
});

const warning =
  "|| echo '::warning::An image scan failed. Read the cause and fix lines above.' >&2";

test("runs each image scan from source through the loader, with one warning line for a scan that does not run", () => {
  const scanCalls = releaseSteps
    .flatMap((step) => (step.run ?? "").split("\n"))
    .filter((line) => line.includes("image-scan-run.ts"));
  expect(scanCalls).toHaveLength(8);
  for (const call of scanCalls) {
    expect(call).toContain("node --import ");
    expect(call).toContain("tools/kore/src/images/image-scan-loader.mjs");
    expect(call.endsWith(warning)).toBe(true);
  }
});
