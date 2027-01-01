import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";

interface Step {
  name?: string;
  run?: string;
  if?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
  "continue-on-error"?: boolean;
}

interface Job {
  needs?: string;
  if?: string;
  outputs?: Record<string, string>;
  permissions?: Record<string, string>;
  "timeout-minutes"?: number;
  steps?: Step[];
}

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
const workflow = parse(
  readFileSync(`${repository}.github/workflows/release.yaml`, "utf8"),
) as { jobs: Record<string, Job> };
const mise = readFileSync(`${repository}.mise.toml`, "utf8");
const toolPin = (name: string) =>
  new RegExp(`^${name} = "([^"]+)"$`, "m").exec(mise)?.[1];
const releaseSteps = workflow.jobs.release?.steps ?? [];

const scanCalls = releaseSteps
  .flatMap((step) => (step.run ?? "").split("\n"))
  .filter((line) => line.includes("image-scan-run.ts"));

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
    scan: "image-scan-run.ts --target reference=",
  },
  {
    step: "Build, push, sign and verify the static frontend template image",
    scan: "--target static-frontend=",
  },
  {
    step: "Build, push, sign and verify the Backstage image",
    scan: "--target backstage=",
  },
  {
    step: "Build, push, sign and verify the kore-backup image",
    scan: "--target kore-backup=",
  },
  {
    step: "Build, push, sign and verify the canary-prober image",
    scan: "--target canary-prober=",
  },
  {
    step: "Build, push, sign and verify the kore-uptime-publisher image",
    scan: "--target kore-uptime-publisher=",
  },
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

test("scans each of the eight images it builds", () => {
  expect(scanCalls).toHaveLength(8);
  const targets = new Set(
    scanCalls
      .map((line) => /--target ([a-z-]+)=/.exec(line)?.[1])
      .filter((name): name is string => name !== undefined),
  );
  expect([...targets].sort((a, b) => a.localeCompare(b))).toEqual([
    "backstage",
    "canary-prober",
    "keycloak",
    "kore-backup",
    "kore-uptime-publisher",
    "kotlin-bff",
    "reference",
    "static-frontend",
  ]);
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
  expect(stepNamed("Scan the Keycloak image before its push")?.run).toContain(
    "--target keycloak=",
  );
});

test("builds and scans the Kotlin BFF image once before its push and signature", () => {
  const names = releaseSteps.map((step) => step.name);
  const buildAndScan = names.indexOf(
    "Build and scan the Kotlin BFF image before its push",
  );
  const publish = names.indexOf(
    "Push, sign and verify the Kotlin BFF template image",
  );
  expect(buildAndScan).toBeGreaterThan(-1);
  expect(buildAndScan).toBeLessThan(publish);
  const buildLines = linesOf(
    "Build and scan the Kotlin BFF image before its push",
  );
  expect(buildLines).toContain(
    'mise exec -- gradle --no-daemon -p templates/kotlin-bff jibDockerBuild --image="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  expect(buildLines.join("\n")).toContain(
    '--target kotlin-bff="$BFF_TEMPLATE_IMAGE:$TAG"',
  );
  const publishLines = linesOf(
    "Push, sign and verify the Kotlin BFF template image",
  );
  expect(
    publishLines.findIndex((line) => line.startsWith("docker push ")),
  ).toBeLessThan(
    publishLines.findIndex((line) => line.includes("cosign sign ")),
  );
  const gradleLines = releaseSteps
    .flatMap((step) => (step.run ?? "").split("\n"))
    .filter((line) => /\bgradle\b/.test(line) && line.includes("kotlin-bff"));
  expect(gradleLines).toHaveLength(1);
});

test("runs every scan through the source loader and lets a failed scan stop no release", () => {
  for (const call of scanCalls) {
    expect(call).toContain("image-scan-loader.mjs");
    expect(call.endsWith("|| true")).toBe(true);
  }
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
  const upload = stepNamed("Upload the image scan database records");
  expect(collect?.if).toBe("always()");
  expect(upload?.if).toBe("always()");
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
  expect(attach?.permissions?.contents).toBe("write");
  const run = (attach?.steps ?? []).map((step) => step.run ?? "").join("\n");
  expect(run).toContain("gh release upload");
  expect(run).not.toContain("--clobber");
  expect(run).toContain("already carries");
});
