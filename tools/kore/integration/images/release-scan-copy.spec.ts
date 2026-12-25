import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { parse } from "yaml";

interface Step {
  name?: string;
  run?: string;
}

const workflowFile = fileURLToPath(
  new URL("../../../../.github/workflows/release.yaml", import.meta.url),
);
const workflow = parse(readFileSync(workflowFile, "utf8")) as {
  jobs: Record<string, { steps?: Step[] }>;
};
const releaseSteps = workflow.jobs.release?.steps ?? [];
const copyStep = releaseSteps.find(
  (step) => step.name === "Scan a local copy of the Kotlin BFF image",
);
const scanWarning =
  "::warning::An image scan failed. Read the cause and fix lines above.";
const copyWarning =
  "::warning::The job did not build or load the local copy of the Kotlin BFF image, so no scan ran. Read the Gradle or Docker error above and fix it.";

let root: string | undefined;

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true });
  }
  root = undefined;
});

function stub(bin: string, name: string, body: string): void {
  const file = join(bin, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
}

function runCopyStep(fails: {
  gradle?: boolean;
  docker?: boolean;
  scan?: boolean;
}): { status: number | null; stderr: string } {
  root = mkdtempSync(join(tmpdir(), "bff-copy-"));
  const bin = join(root, "bin");
  const java = join(root, "jdk/bin");
  const templates = join(root, "templates/kotlin-bff");
  mkdirSync(bin, { recursive: true });
  mkdirSync(java, { recursive: true });
  mkdirSync(templates, { recursive: true });
  stub(
    bin,
    "mise",
    'if [ "$1" = exec ]; then shift; fi\nif [ "$1" = -- ]; then shift; fi\nexec "$@"',
  );
  stub(bin, "gradle", fails.gradle ? "exit 1" : "exit 0");
  stub(bin, "docker", fails.docker ? "exit 1" : "exit 0");
  stub(bin, "node", fails.scan ? "exit 1" : "exit 0");
  const result = spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", copyStep?.run ?? ""],
    {
      cwd: templates,
      encoding: "utf8",
      env: {
        PATH: `${bin}:/usr/bin:/bin`,
        GITHUB_WORKSPACE: root,
        RUNNER_TEMP: root,
        TAG: "v1.2.3",
        BFF_TEMPLATE_IMAGE: "ghcr.io/corekraft/kore/templates/kotlin-bff",
        JAVA_HOME_21_X64: join(root, "jdk"),
      },
    },
  );
  return { status: result.status, stderr: result.stderr };
}

test("a failed Gradle copy of the Kotlin BFF image warns that no scan ran and exits zero, so the publish step still runs", () => {
  const result = runCopyStep({ gradle: true });
  expect(result.status).toBe(0);
  expect(result.stderr).toContain(copyWarning);
  expect(result.stderr).not.toContain(scanWarning);
});

test("a failed docker load of the Kotlin BFF copy warns that no scan ran and exits zero, so the publish step still runs", () => {
  const result = runCopyStep({ docker: true });
  expect(result.status).toBe(0);
  expect(result.stderr).toContain(copyWarning);
  expect(result.stderr).not.toContain(scanWarning);
});

test("a scan that does not run after the copy warns and exits zero", () => {
  const result = runCopyStep({ scan: true });
  expect(result.status).toBe(0);
  expect(result.stderr).toContain(scanWarning);
});

test("a copy that builds, loads and scans prints no warning", () => {
  const result = runCopyStep({});
  expect(result.status).toBe(0);
  expect(result.stderr).not.toContain("::warning::");
});

test("the publish step is a separate step that runs after the copy step", () => {
  const names = releaseSteps.map((step) => step.name);
  const copy = names.indexOf("Scan a local copy of the Kotlin BFF image");
  const publish = names.indexOf(
    "Build, push, sign and verify the Kotlin BFF template image",
  );
  expect(copy).toBeGreaterThanOrEqual(0);
  expect(publish).toBeGreaterThan(copy);
  expect(copyStep?.run).not.toContain("gradle --no-daemon jib --image");
});
