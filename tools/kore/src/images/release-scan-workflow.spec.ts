import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { toolBudgetMs, wholeRunBudgetMs } from "./image-scan-budget.js";

interface Step {
  name?: string;
  run?: string;
  if?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
  "continue-on-error"?: boolean;
  "working-directory"?: string;
  "timeout-minutes"?: number;
}

interface Job {
  needs?: string;
  if?: string;
  outputs?: Record<string, string>;
  permissions?: Record<string, string>;
  "continue-on-error"?: boolean;
  "timeout-minutes"?: number;
  steps?: Step[];
}

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
const workflow = parse(
  readFileSync(`${repository}.github/workflows/release.yaml`, "utf8"),
) as { jobs: Record<string, Job> };
const scanScriptPath = ".github/scripts/scan-release-image.sh";
const scanScript = readFileSync(`${repository}${scanScriptPath}`, "utf8");
const bffGradlePath = `${repository}templates/kotlin-bff/build.gradle.kts`;
const ln = readFileSync(bffGradlePath, "utf8").split("\n");
const mise = readFileSync(`${repository}.mise.toml`, "utf8");
const toolPin = (name: string) =>
  new RegExp(`^${name} = "([^"]+)"$`, "m").exec(mise)?.[1];
const releaseSteps = workflow.jobs.release?.steps ?? [];
const scriptLinesOf = (step: Step | undefined): string[] =>
  (step?.run ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.includes("scan-release-image.sh"));

const scanCalls = releaseSteps.flatMap(scriptLinesOf);

const stepNamed = (name: string) =>
  releaseSteps.find((step) => step.name === name);

function linesOf(name: string): string[] {
  return (stepNamed(name)?.run ?? "").split("\n").map((line) => line.trim());
}

function commandIndex(lines: string[], pattern: RegExp): number {
  return lines.findIndex((line) => pattern.test(line));
}

const inlineScans = [
  {
    step: "Build and push the reference image",
    scan: "scan-release-image.sh reference ",
  },
  {
    step: "Build, push, sign and verify the static frontend template image",
    scan: "scan-release-image.sh static-frontend ",
  },
  {
    step: "Build, push, sign and verify the Backstage image",
    scan: "scan-release-image.sh backstage ",
  },
  {
    step: "Build, push, sign and verify the kore-backup image",
    scan: "scan-release-image.sh kore-backup ",
  },
  {
    step: "Build, push, sign and verify the canary-prober image",
    scan: "scan-release-image.sh canary-prober ",
  },
];

const scanStepNames = [
  "Install the pinned Node, Syft and Grype for the image scans",
  "Build and scan the Kotlin BFF image tar before its push",
  "Scan the Keycloak image before its push",
  "Collect the image scan database records",
  "Name the image scan database record",
  "Upload the image scan database records",
];

test("pins Syft and Grype to exact versions in the mise tools", () => {
  expect(toolPin("syft")).toMatch(/^\d+\.\d+\.\d+$/);
  expect(toolPin("grype")).toMatch(/^\d+\.\d+\.\d+$/);
});

test("installs the pinned Node, Syft and Grype through mise, and a failed install stops no release", () => {
  const install = stepNamed(
    "Install the pinned Node, Syft and Grype for the image scans",
  );
  expect(install?.run).toContain("mise install node syft grype");
  expect(install?.["continue-on-error"]).toBe(true);
  expect(
    releaseSteps.some((step) => step.run?.includes("releases/download")),
  ).toBe(false);
});

test("keeps the scan tool folders in one variable that only the scan command reads", () => {
  const install = stepNamed(
    "Install the pinned Node, Syft and Grype for the image scans",
  );
  expect(install?.run).toContain("IMAGE_SCAN_PATH");
  expect(install?.run).not.toContain("GITHUB_PATH");
  expect(
    releaseSteps.filter((step) => (step.run ?? "").includes("IMAGE_SCAN_PATH")),
  ).toHaveLength(1);
  for (const step of releaseSteps) {
    expect(step.run ?? "").not.toContain("GITHUB_PATH");
  }
  expect(scanScript).toContain("IMAGE_SCAN_PATH");
  expect(scanScript).toContain("PATH=");
});

test("scans each of the seven images it builds with the one scan script", () => {
  expect(scanCalls).toHaveLength(7);
  const targets = new Set(
    scanCalls
      .map((line) => /scan-release-image\.sh ([a-z-]+) /.exec(line)?.[1])
      .filter((name): name is string => name !== undefined),
  );
  expect([...targets].sort((a, b) => a.localeCompare(b))).toEqual([
    "backstage",
    "canary-prober",
    "keycloak",
    "kore-backup",
    "kotlin-bff",
    "reference",
    "static-frontend",
  ]);
  for (const line of scanCalls) {
    expect(line).toContain("bash .github/scripts/scan-release-image.sh ");
    expect(line.endsWith("|| true")).toBe(true);
  }
  expect(scanScript).toContain("image-scan-loader.mjs");
  expect(scanScript).toContain("image-scan-run.ts");
});

test.each(inlineScans)(
  "scans the image before its push and signature in $step",
  ({ step, scan }) => {
    const lines = linesOf(step);
    const scanIndex = commandIndex(lines, new RegExp(scan));
    const pushIndex = commandIndex(lines, /docker push /);
    const signIndex = commandIndex(lines, /cosign sign /);
    expect(scanIndex).toBeGreaterThan(-1);
    expect(scanIndex).toBeLessThan(pushIndex);
    if (signIndex >= 0) {
      expect(scanIndex).toBeLessThan(signIndex);
    }
  },
);

test("signs the reference digest in a step after its build and scan", () => {
  const names = releaseSteps.map((step) => step.name);
  const build = names.indexOf("Build and push the reference image");
  const sign = names.indexOf("Sign the digest");
  expect(build).toBeGreaterThan(-1);
  expect(sign).toBeGreaterThan(build);
});

test("scans the Keycloak image in a step before its push and signature", () => {
  const names = releaseSteps.map((step) => step.name);
  const scan = names.indexOf("Scan the Keycloak image before its push");
  const push = names.indexOf("Push, sign and verify the Keycloak image");
  expect(scan).toBeGreaterThan(-1);
  expect(scan).toBeLessThan(push);
  expect(
    scriptLinesOf(stepNamed("Scan the Keycloak image before its push")),
  ).toEqual([
    'bash .github/scripts/scan-release-image.sh keycloak "$KEYCLOAK_IMAGE:$TAG" || true',
  ]);
});
test("stages the extras before jibBuildTar packs the Kotlin BFF image", () =>
  expect(ln).toContain(
    'tasks.named("jibBuildTar") { dependsOn(stageExtras) }',
  ));

test("scans the Kotlin BFF tar before the unchanged jib push and signature", () => {
  const names = releaseSteps.map((step) => step.name);
  const scan = names.indexOf(
    "Build and scan the Kotlin BFF image tar before its push",
  );
  const publish = names.indexOf(
    "Build, push, sign and verify the Kotlin BFF template image",
  );
  expect(scan).toBeGreaterThan(-1);
  expect(scan).toBeLessThan(publish);
  const scanLines = linesOf(
    "Build and scan the Kotlin BFF image tar before its push",
  );
  expect(scanLines).toContain(
    'mise exec -- gradle --no-daemon -p templates/kotlin-bff jibBuildTar --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  expect(scanLines.join("\n")).toContain(
    'bash .github/scripts/scan-release-image.sh kotlin-bff "docker-archive:templates/kotlin-bff/build/jib-image.tar" || true',
  );
  const publishStep = stepNamed(
    "Build, push, sign and verify the Kotlin BFF template image",
  );
  expect(publishStep?.["working-directory"]).toBe("templates/kotlin-bff");
  const publishLines = linesOf(
    "Build, push, sign and verify the Kotlin BFF template image",
  );
  expect(publishLines).toContain(
    'mise exec -- gradle --no-daemon jib --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  expect(publishLines.join("\n")).toContain(
    'BFF_TEMPLATE_DIGEST="$(cat build/jib-image.digest)"',
  );
  expect(publishLines.join("\n")).not.toContain("docker push");
  expect(
    publishLines.findIndex((line) => line.includes("jib --image=")),
  ).toBeLessThan(
    publishLines.findIndex((line) => line.includes("cosign sign ")),
  );
  const gradleLines = releaseSteps
    .flatMap((step) => (step.run ?? "").split("\n"))
    .filter((line) => /\bgradle\b/.test(line) && line.includes("kotlin-bff"));
  expect(gradleLines).toHaveLength(1);
});

test("every step of the scan fails no release through continue-on-error or a fixed exit 0 and every scan step of its own has a time limit", () => {
  const scanSteps = releaseSteps.filter(
    (step) =>
      scanStepNames.includes(step.name ?? "") ||
      (step.run ?? "").includes("scan-release-image.sh"),
  );
  const names = new Set(scanSteps.map((step) => step.name));
  for (const name of scanStepNames) {
    expect(names.has(name), name).toBe(true);
  }
  for (const step of scanSteps) {
    const commands = scriptLinesOf(step);
    const fixedExitZero =
      commands.length > 0 && commands.every((line) => line.endsWith("|| true"));
    const safe = step["continue-on-error"] === true || fixedExitZero;
    expect(
      safe,
      `${step.name ?? step.uses ?? "step"} needs continue-on-error: true or a scan command that ends in || true`,
    ).toBe(true);
  }
  const fixedLimits: Record<string, number> = {
    "Install the pinned Node, Syft and Grype for the image scans": 3,
    "Build and scan the Kotlin BFF image tar before its push": 6,
  };
  for (const name of scanStepNames) {
    const limit = fixedLimits[name] ?? 3;
    const minutes = stepNamed(name)?.["timeout-minutes"] ?? 0;
    expect(minutes, `${name} needs timeout-minutes`).toBeGreaterThan(0);
    expect(
      minutes,
      `${name} needs a time limit of no more than ${limit} minutes`,
    ).toBeLessThanOrEqual(limit);
    if (fixedLimits[name] !== undefined) {
      expect(minutes, name).toBe(limit);
    }
  }
});

test("caps each scan tool at 5 minutes and the seven scans at 8 minutes, under the 30-minute release job", () => {
  const releaseJobMinutes = workflow.jobs.release?.["timeout-minutes"] ?? 0;
  expect(releaseJobMinutes).toBe(30);
  expect(toolBudgetMs).toBe(5 * 60 * 1000);
  expect(wholeRunBudgetMs).toBe(8 * 60 * 1000);
  expect(wholeRunBudgetMs).toBeLessThan(30 * 60 * 1000);
  expect(wholeRunBudgetMs).toBeLessThan(releaseJobMinutes * 60 * 1000);
});

test("uploads no SBOM and no report, and passes no report flag to the release scans", () => {
  for (const step of releaseSteps) {
    const uploadPath = step.with?.path ?? "";
    if (step.uses?.startsWith("actions/upload-artifact")) {
      expect(uploadPath).not.toMatch(/spdx|cdx|sbom|report/i);
    }
    expect(step.run ?? "").not.toContain("--report");
  }
});

test("collects and uploads the database records even when the release stops", () => {
  const collect = stepNamed("Collect the image scan database records");
  const name = stepNamed("Name the image scan database record");
  const upload = stepNamed("Upload the image scan database records");
  expect(collect?.if).toBe("always()");
  expect(collect?.["continue-on-error"]).toBe(true);
  expect(name?.if).toBe("always()");
  expect(name?.["continue-on-error"]).toBe(true);
  expect(upload?.if).toBe("always()");
  expect(upload?.["continue-on-error"]).toBe(true);
  expect(upload?.with?.path).toBe(
    "${{ runner.temp }}/image-scan-records/image-scan-database.json",
  );
  expect(workflow.jobs.release?.outputs?.scan_record).toBe(
    "${{ steps.record.outputs.name }}",
  );
  const names = linesOf("Name the image scan database record").join("\n");
  expect(names).toContain(
    "image-scan-database-${{ github.run_id }}-${{ github.run_attempt }}",
  );
});

test("attaches each run's database record to the release without replacing an existing asset", () => {
  const attach = workflow.jobs["attach-scan-database"];
  expect(attach?.needs).toBe("release");
  expect(attach?.if).toContain("always()");
  expect(attach?.if).toContain("github.ref_type == 'tag'");
  expect(attach?.["continue-on-error"]).toBe(true);
  expect(attach?.permissions?.contents).toBe("write");
  const run = (attach?.steps ?? []).map((step) => step.run ?? "").join("\n");
  expect(run).toContain("gh release upload");
  expect(run).not.toContain("--clobber");
  expect(run).toContain("already carries");
});
