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
  "Build and push the reference image|reference",
  "Build, push, sign and verify the static frontend template image|static-frontend",
  "Build, push, sign and verify the Backstage image|backstage",
  "Build, push, sign and verify the kore-backup image|kore-backup",
  "Build, push, sign and verify the canary-prober image|canary-prober",
].map((entry) => {
  const [step, name] = entry.split("|") as [string, string];
  return { step, scan: `scan-release-image.sh ${name} ` };
});

const scanStepNames = [
  "Install the pinned Node, Syft and Grype for the image scans",
  "Scan the pushed Kotlin BFF template image by digest",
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
  expect(scanScript).toContain("image-scan-loader.ts");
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
test("scans the pushed Kotlin BFF image by digest directly after its push and signature", () => {
  const publishName =
    "Build, push, sign and verify the Kotlin BFF template image";
  const scanName = "Scan the pushed Kotlin BFF template image by digest";
  const names = releaseSteps.map((step) => step.name);
  const publish = names.indexOf(publishName);
  expect(publish).toBeGreaterThan(-1);
  expect(names.indexOf(scanName)).toBe(publish + 1);
  const scanStep = stepNamed(scanName);
  expect(scriptLinesOf(scanStep)).toEqual([
    'bash .github/scripts/scan-release-image.sh kotlin-bff "registry:$BFF_TEMPLATE_IMAGE@$BFF_TEMPLATE_DIGEST" || true',
  ]);
  expect(scanStep?.["timeout-minutes"]).toBe(9);
  expect(scanStep?.["continue-on-error"]).toBe(true);
  expect(stepNamed(publishName)?.["working-directory"]).toBe(
    "templates/kotlin-bff",
  );
  const publishLines = linesOf(publishName);
  expect(publishLines).toContain(
    'mise exec -- gradle --no-daemon jib --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  expect(publishLines).toContain(
    'BFF_TEMPLATE_DIGEST="$(cat build/jib-image.digest)"',
  );
  expect(publishLines).toContain(
    'echo "BFF_TEMPLATE_DIGEST=$BFF_TEMPLATE_DIGEST" >> "$GITHUB_ENV"',
  );
  expect(publishLines.join("\n")).not.toContain("docker push");
  expect(
    publishLines.findIndex((line) => line.includes("jib --image=")),
  ).toBeLessThan(
    publishLines.findIndex((line) => line.includes("cosign sign ")),
  );
  const gradleLines = releaseSteps
    .filter(
      (step) =>
        (step["working-directory"] ?? "").includes("kotlin-bff") ||
        (step.run ?? "").includes("kotlin-bff"),
    )
    .flatMap((step) => (step.run ?? "").split("\n"))
    .filter((line) => /\bgradle\b/.test(line));
  expect(gradleLines).toEqual([
    'mise exec -- gradle --no-daemon jib --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  ]);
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
    "Scan the pushed Kotlin BFF template image by digest": 9,
    "Scan the Keycloak image before its push": 9,
    "Collect the image scan database records": 3,
    "Name the image scan database record": 3,
    "Upload the image scan database records": 3,
  };
  for (const name of scanStepNames) {
    const step = stepNamed(name);
    const minutes = step?.["timeout-minutes"] ?? 0;
    expect(minutes, `${name} needs timeout-minutes`).toBe(fixedLimits[name]);
    if ((step?.run ?? "").includes(scanScriptPath)) {
      expect(minutes * 60 * 1000, name).toBeGreaterThan(wholeRunBudgetMs);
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

test("collects a scan incomplete record and public line for each image that left none", () => {
  const script = linesOf("Collect the image scan database records").join("\n");
  const collected = /for name in ([^;]+); do/.exec(script)?.[1]?.split(" ");
  const scanned = scanCalls.map(
    (line) => /scan-release-image\.sh ([a-z-]+) /.exec(line)?.[1] ?? "",
  );
  expect(collected?.sort()).toEqual(scanned.sort());
  expect(script).toContain(
    'file="$RUNNER_TEMP/image-scan/$name.database.json"',
  );
  expect(script).toContain('if [ ! -f "$file" ]; then');
  expect(script).toContain(
    'printf \'{"target":"%s","database":{"cause":"scan incomplete"}}\\n\' "$name" > "$file"',
  );
  expect(script).toContain('echo "$name: scan failed: scan incomplete"');
  expect(script).not.toContain("'[]'");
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
