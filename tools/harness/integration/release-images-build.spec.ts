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
import { afterAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const SCRIPT = ".github/scripts/build-release-images.sh";
const GUARD_NAME = "Refuse a dispatch on a branch that check does not run on";
const RELEASE_BRANCH = "release-please--branches--main";

type Step = {
  id?: string;
  name?: string;
  uses?: string;
  with?: Record<string, unknown>;
  if?: string;
  env?: Record<string, string>;
  run?: string;
};
type Job = {
  needs?: string | string[];
  if?: string;
  "runs-on"?: string;
  "timeout-minutes"?: number;
  permissions?: Record<string, string>;
  steps?: Step[];
};
type Workflow = { jobs: Record<string, Job> };

function workflow(file: string): Workflow {
  return JSON.parse(
    execFileSync(
      "yq",
      ["-o=json", ".", join(repo, ".github/workflows", file)],
      {
        encoding: "utf8",
      },
    ),
  );
}

const temps: string[] = [];
afterAll(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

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

function runFilter(
  env: Record<string, string>,
  range = "true",
): Record<string, string> {
  const step = workflow("check.yml").jobs.changes?.steps?.find(
    (s) => s.id === "filter",
  );
  const script = step?.run ?? "";
  const folder = tempDir("harness-release-images-filter-");
  const bin = join(folder, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), "#!/usr/bin/env bash\nexit 0\n");
  chmodSync(join(bin, "git"), 0o755);
  const filter = join(folder, "filter.sh");
  writeFileSync(filter, script);
  const output = join(folder, "output");
  writeFileSync(output, "");
  const run = spawnSync("bash", [filter], {
    cwd: folder,
    env: cleanGitEnv({
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      GITHUB_OUTPUT: output,
      RANGE: range,
      BASE_SHA: "a".repeat(40),
      HEAD_SHA: "b".repeat(40),
      HEAD_REF: "",
      HEAD_REPO: "",
      REPOSITORY: "corekraft/kore",
      EVENT_NAME: "push",
      REF_NAME: "main",
      ...env,
    }),
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
  return readOutputs(output);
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

type BuildRun = {
  status: number | null;
  stderr: string;
  calls: string[];
  jar: string;
  context: string;
};

function runBuild(extraEnv: Record<string, string> = {}): BuildRun {
  const folder = tempDir("harness-release-images-build-");
  const bin = join(folder, "bin");
  mkdirSync(bin);
  for (const [name, text] of [
    ["docker", FAKE_DOCKER],
    ["mise", FAKE_MISE],
    ["cosign", FAKE_COSIGN],
  ]) {
    writeFileSync(join(bin, name), text);
    chmodSync(join(bin, name), 0o755);
  }
  const log = join(folder, "calls.log");
  const jarLog = join(folder, "jar.log");
  const contextLog = join(folder, "context.log");
  writeFileSync(log, "");
  const run = spawnSync("bash", [join(repo, SCRIPT)], {
    cwd: folder,
    env: cleanGitEnv({
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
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

describe("the release image build job of check", () => {
  const job = () => workflow("check.yml").jobs["release-images-build"];

  it("runs only on release_images, with a read-only token and no registry write", () => {
    const body = job();
    expect(body).toBeDefined();
    expect(body?.needs).toBe("changes");
    expect(body?.if).toBe("needs.changes.outputs.release_images == 'true'");
    expect(body?.["runs-on"]).toBe("ubuntu-latest");
    expect(body?.["timeout-minutes"]).toBe(30);
    expect(body?.permissions).toEqual({ contents: "read" });
    const text = JSON.stringify(body);
    expect(text).not.toContain("packages");
    expect(text).not.toContain("id-token");
    expect(text).not.toContain("secrets.");
    expect(text).not.toMatch(/docker login|docker push|cosign|ghcr\\.io/);
    expect(body?.steps?.every((step) => step.if === undefined)).toBe(true);
  });

  it("runs the guard first, then checkout, the pinned toolchains and the build script", () => {
    const steps = job()?.steps ?? [];
    expect(steps[0]?.name).toBe(GUARD_NAME);
    const checkout = steps.find((step) =>
      step.uses?.startsWith("actions/checkout@"),
    );
    expect(checkout?.uses).toBe(
      "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    );
    expect(checkout?.with).toEqual({ "persist-credentials": false });
    const mise = steps.find((step) =>
      step.uses?.startsWith("jdx/mise-action@"),
    );
    expect(mise?.uses).toBe(
      "jdx/mise-action@b44d12e7d0d8ee7461bb893e1b1993500433185b",
    );
    expect(mise?.with?.install_args).toBe(
      "java@temurin-21.0.13.1+2.0.LTS java@temurin-25.0.2+10.0.LTS gradle@9.9.1",
    );
    const build = steps.find((step) => step.run === `bash ${SCRIPT}`);
    expect(build).toBeDefined();
    expect(steps.indexOf(build ?? {})).toBeGreaterThan(
      steps.indexOf(checkout ?? {}),
    );
  });

  it("stays in the needs list of the check aggregate, which passes a skipped job", () => {
    const check = workflow("check.yml").jobs.check;
    expect(check?.needs).toContain("release-images-build");
    expect(check?.if).toBe("always()");
  });
});

describe("the release_images filter of check", () => {
  it("sets release_images true for the release pull request in this repository", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: RELEASE_BRANCH,
      HEAD_REPO: "corekraft/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "123/merge",
    });
    expect(outputs.release_images).toBe("true");
  });

  it("sets release_images true for a workflow_dispatch on the release branch", () => {
    const outputs = runFilter({
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: RELEASE_BRANCH,
    });
    expect(outputs.release_images).toBe("true");
  });

  it("sets release_images false for a fork pull request with the same branch name", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: RELEASE_BRANCH,
      HEAD_REPO: "someone/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "123/merge",
    });
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a pull request on another branch", () => {
    const outputs = runFilter({
      EVENT_NAME: "pull_request",
      HEAD_REF: "feature/x",
      HEAD_REPO: "corekraft/kore",
      REPOSITORY: "corekraft/kore",
      REF_NAME: "124/merge",
    });
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a push run with no range, before the range check", () => {
    const outputs = runFilter(
      {
        EVENT_NAME: "push",
        HEAD_REF: RELEASE_BRANCH,
        REF_NAME: "main",
      },
      "false",
    );
    expect(outputs.release_images).toBe("false");
  });

  it("sets release_images false for a workflow_dispatch on main", () => {
    const outputs = runFilter({
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: "main",
    });
    expect(outputs.release_images).toBe("false");
  });
});

describe("the release image build script", () => {
  const releaseJobText = JSON.stringify(workflow("release.yaml").jobs.release);

  it("builds all eight images against the release job contexts and Dockerfiles", () => {
    const run = runBuild();
    expect(run.status, run.stderr).toBe(0);
    const context = run.context;
    expect(context).not.toBe("");
    expect(run.jar).toBe("present");
    expect(run.calls).toEqual([
      "docker build --tag kore-release-check/reference:check apps/reference",
      "docker build --tag kore-release-check/static-frontend:check templates/static-frontend",
      "mise exec java@temurin-21.0.13.1+2.0.LTS gradle@9.9.1 -- gradle --no-daemon -p templates/kotlin-bff jibDockerBuild --image=kore-release-check/kotlin-bff:check",
      "docker build --tag kore-release-check/backstage:check images/backstage",
      "docker build --file images/kore-backup/Dockerfile --tag kore-release-check/kore-backup:check tools/kore",
      "mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p images/keycloak/session-mapper jar",
      `docker build --file images/keycloak/Dockerfile --tag kore-release-check/keycloak:check ${context}`,
      "docker build --file images/canary-prober/Dockerfile --tag kore-release-check/canary-prober:check tools/kore",
      "docker build --file images/uptime-publisher/Dockerfile --tag kore-release-check/kore-uptime-publisher:check tools/harness",
    ]);
    expect(existsSync(context)).toBe(false);
    for (const fragment of [
      "apps/reference",
      "templates/static-frontend",
      "templates/kotlin-bff",
      "images/backstage",
      "images/kore-backup/Dockerfile",
      "images/keycloak/session-mapper",
      "images/keycloak/Dockerfile",
      "images/canary-prober/Dockerfile",
      "images/uptime-publisher/Dockerfile",
      "tools/kore",
      "tools/harness",
    ]) {
      expect(releaseJobText).toContain(fragment);
    }
  });

  it("logs in, pushes and signs nothing, and names no registry", () => {
    const script = readFileSync(join(repo, SCRIPT), "utf8");
    expect(script).not.toMatch(
      /docker login|docker push|cosign|ghcr\\.io|registry/i,
    );
    const run = runBuild();
    expect(run.status, run.stderr).toBe(0);
    expect(
      run.calls.filter(
        (call) =>
          /^docker (login|push)\\b/.test(call) || /^cosign\\b/.test(call),
      ),
    ).toEqual([]);
  });

  it("exits non-zero when a Docker build fails", () => {
    const run = runBuild({ FAIL_DOCKER: "1" });
    expect(run.status).not.toBe(0);
  });
});
