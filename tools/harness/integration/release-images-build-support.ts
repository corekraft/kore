import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
export const repo = resolve(here, "../../..");
export const SCRIPT = ".github/scripts/build-release-images.sh";
export const GUARD_NAME =
  "Refuse a dispatch on a branch that check does not run on";
export const RELEASE_BRANCH = "release-please--branches--main";

export type Step = {
  id?: string;
  name?: string;
  uses?: string;
  with?: Record<string, unknown>;
  if?: string;
  env?: Record<string, string>;
  run?: string;
  "working-directory"?: string;
};
export type Job = {
  needs?: string | string[];
  if?: string;
  "runs-on"?: string;
  "timeout-minutes"?: number;
  permissions?: Record<string, string>;
  steps?: Step[];
};
export type Workflow = { jobs: Record<string, Job> };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isWorkflow = (value: unknown): value is Workflow =>
  isRecord(value) && isRecord(value["jobs"]);

export function workflow(file: string): Workflow {
  const parsed: unknown = JSON.parse(
    execFileSync(
      "yq",
      ["-o=json", ".", join(repo, ".github/workflows", file)],
      { encoding: "utf8" },
    ),
  );
  if (!isWorkflow(parsed)) {
    throw new Error(
      `.github/workflows/${file} has no jobs object. Add its jobs or fix the workflow file.`,
    );
  }
  return parsed;
}

const temps: string[] = [];

export function cleanupTemps(): void {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

function readOutputs(file: string): Record<string, string> {
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .trim()
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
}

export function runFilter(
  env: Record<string, string>,
  range = "true",
  changed = "",
): Record<string, string> {
  const step = workflow("check.yml").jobs.changes?.steps?.find(
    (s) => s.id === "filter",
  );
  const script = step?.run ?? "";
  const folder = tempDir("harness-release-images-filter-");
  const bin = join(folder, "bin");
  mkdirSync(bin);
  const fakeGit = `#!/usr/bin/env bash
if [ "$1" = diff ]; then
  printf '%s' "$FAKE_CHANGED"
fi
exit 0
`;
  writeFileSync(join(bin, "git"), fakeGit);
  chmodSync(join(bin, "git"), 0o755);
  const filter = join(folder, "filter.sh");
  writeFileSync(filter, script);
  const output = join(folder, "output");
  writeFileSync(output, "");
  const inheritedPath = process.env.PATH ?? "";
  const run = spawnSync("bash", [filter], {
    cwd: folder,
    env: cleanGitEnv({
      ...process.env,
      PATH: `${bin}:${inheritedPath}`,
      GITHUB_OUTPUT: output,
      RANGE: range,
      BASE_SHA: "a".repeat(40),
      HEAD_SHA: "b".repeat(40),
      FAKE_CHANGED: changed,
      HEAD_REF: "",
      HEAD_REPO: "",
      REPOSITORY: "corekraft/kore",
      EVENT_NAME: "push",
      REF_NAME: "main",
      ...env,
    }),
    encoding: "utf8",
  });
  expectStatus(run.status, run.stderr);
  return readOutputs(output);
}

function expectStatus(status: number | null, stderr: string): void {
  if (status !== 0) {
    throw new Error(`command failed with status ${status}: ${stderr}`);
  }
}

const FAKE_DOCKER = `#!/usr/bin/env bash
printf 'docker %s\\n' "$*" >> "$FAKE_LOG"
if [ "$FAIL_DOCKER" = 1 ]; then
  exit 1
fi
last=""
for arg in "$@"; do
  last="$arg"
done
if printf '%s\\n' "$@" | grep -qx 'images/keycloak/Dockerfile'; then
  if [ -f "$last/session-mapper.jar" ]; then
    printf 'present\\n' > "$FAKE_JAR_LOG"
  else
    printf 'missing\\n' > "$FAKE_JAR_LOG"
  fi
  printf '%s\\n' "$last" > "$FAKE_CONTEXT_LOG"
fi
`;

const FAKE_MISE = `#!/usr/bin/env bash
printf 'mise %s\\n' "$*" >> "$FAKE_LOG"
if printf '%s\\n' "$@" | grep -qx 'jar'; then
  mkdir -p images/keycloak/session-mapper/build/libs
  : > images/keycloak/session-mapper/build/libs/keycloak-session-mapper.jar
fi
`;

const FAKE_COSIGN = `#!/usr/bin/env bash
printf 'cosign %s\\n' "$*" >> "$FAKE_LOG"
`;

export type BuildRun = {
  status: number | null;
  stderr: string;
  calls: string[];
  jar: string;
  context: string;
};

export function runBuild(extraEnv: Record<string, string> = {}): BuildRun {
  const folder = tempDir("harness-release-images-build-");
  const bin = join(folder, "bin");
  mkdirSync(bin);
  const fakes: Array<[string, string]> = [
    ["docker", FAKE_DOCKER],
    ["mise", FAKE_MISE],
    ["cosign", FAKE_COSIGN],
  ];
  for (const [name, text] of fakes) {
    writeFileSync(join(bin, name), text);
    chmodSync(join(bin, name), 0o755);
  }
  const log = join(folder, "calls.log");
  const jarLog = join(folder, "jar.log");
  const contextLog = join(folder, "context.log");
  writeFileSync(log, "");
  const inheritedPath = process.env.PATH ?? "";
  const run = spawnSync("bash", [join(repo, SCRIPT)], {
    cwd: folder,
    env: cleanGitEnv({
      ...process.env,
      PATH: `${bin}:${inheritedPath}`,
      FAKE_LOG: log,
      FAKE_JAR_LOG: jarLog,
      FAKE_CONTEXT_LOG: contextLog,
      ...extraEnv,
    }),
    encoding: "utf8",
  });
  return {
    status: run.status,
    stderr: run.stderr,
    calls: readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .filter((line) => line.length > 0),
    jar: existsSync(jarLog) ? readFileSync(jarLog, "utf8").trim() : "",
    context: existsSync(contextLog)
      ? readFileSync(contextLog, "utf8").trim()
      : "",
  };
}
