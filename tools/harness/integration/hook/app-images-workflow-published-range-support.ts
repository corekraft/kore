import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanGitEnv } from "../../src/testing/index.js";
import { runStep } from "./app-images-workflow-support.js";
import type { StepRun } from "./app-images-workflow-support.js";

export const STEPS = {
  read: "Read the published-range value from the vps overlay at the platform commit the caller pinned",
  find: "Find the last published commit of each image",
  bases: "Give each image its eval base to the later jobs",
  tag: "Tag each signed image published-main and published-sha",
  eval: "Evaluate each image; a failing eval stops the run before any signature",
};
export const KEY = "app-eval-published-range";
export const DIGEST = `sha256:${"a".repeat(64)}`;
export const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;
export const REF = "ghcr.io/corekraft/kore/api";
export const NO_COMMIT = "1".repeat(40);

export interface Commits {
  readonly older: string;
  readonly head: string;
}

export type Registry = Readonly<Record<string, string>>;

const MISE = `[ "$1" = exec ] && shift
[ "$1" = -- ] && shift
exec "$@"`;

const CRANE = (failWith: string): string => `reg="$(dirname "$0")/../registry"
echo "crane $*" >> "$(dirname "$0")/../calls"
case "$1" in
  digest)
    found="$(awk -v t="\${2##*:}" '$1 == t { print $2 }' "$reg")"
    if [ -z "$found" ]; then echo "${failWith}" >&2; exit 1; fi
    echo "$found";;
  ls)
    if grep -q '^ls-fails ' "$reg"; then echo "UNAUTHORIZED: ls refused" >&2; exit 1; fi
    awk '{ print $1 }' "$reg";;
esac`;

const NOT_FOUND = "MANIFEST_UNKNOWN: manifest unknown";

export function outputOf(result: StepRun): string {
  const file = join(result.root, "github-output");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

export function readOverlay(body: string, features: unknown): StepRun {
  return runStep(body, STEPS.read, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup: (root) => {
      const path = join(root, "infra/environments/vps/environment.yaml");
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify({ name: "vps", features }));
    },
  });
}

function makeApp(app: string): Commits {
  mkdirSync(app, { recursive: true });
  const git = (...args: string[]): string =>
    spawnSync(
      "git",
      ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args],
      {
        cwd: app,
        encoding: "utf8",
        env: cleanGitEnv({ ...process.env, HOME: app }),
      },
    ).stdout.trim();
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "first");
  const older = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "second");
  return { older, head: git("rev-parse", "HEAD") };
}

function seed(root: string, registry: Registry): void {
  const lines = Object.entries(registry).map(([tag, d]) => `${tag} ${d}\n`);
  writeFileSync(join(root, "registry"), lines.join(""));
  mkdirSync(join(root, "out"));
  const candidate = {
    name: "api",
    ref: REF,
    digest: DIGEST,
    carriesPlan: false,
  };
  const plan = { version: "1.2.3", migrations: false, images: [] };
  writeFileSync(
    join(root, "out", "candidates.ndjson"),
    `${JSON.stringify(candidate)}\n`,
  );
  writeFileSync(join(root, "out", "plan.json"), JSON.stringify(plan));
}

export function findRun(
  body: string,
  publishedRange: string,
  registryOf: (commits: Commits) => Registry,
  failWith = NOT_FOUND,
): StepRun {
  let commits: Commits = { older: "", head: "" };
  return runStep(body, STEPS.find, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      APP: join(root, "app"),
      SHA: commits.head,
      PUBLISHED_RANGE: publishedRange,
    }),
    stubs: { mise: MISE, crane: CRANE(failWith) },
    setup: (root) => {
      commits = makeApp(join(root, "app"));
      seed(root, registryOf(commits));
    },
  });
}

export function callsOf(result: StepRun): string[] {
  const file = join(result.root, "calls");
  return existsSync(file)
    ? readFileSync(file, "utf8").trimEnd().split("\n")
    : [];
}

export function baseFile(result: StepRun): string | undefined {
  const file = join(result.root, "out", "api.base");
  return existsSync(file) ? readFileSync(file, "utf8").trim() : undefined;
}

export function basesRun(body: string, withBase: string | undefined): StepRun {
  return runStep(body, STEPS.bases, {
    env: (root) => ({
      OUT: join(root, "out"),
      BASE: NO_COMMIT,
      GITHUB_OUTPUT: join(root, "github-output"),
    }),
    setup: (root) => {
      seed(root, {});
      if (withBase !== undefined) {
        writeFileSync(join(root, "out", "api.base"), `${withBase}\n`);
      }
    },
  });
}

export function evalRun(
  body: string,
  withBase: string | undefined,
  bases?: string,
): StepRun {
  return runStep(body, STEPS.eval, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      SHA: "0".repeat(40),
      BASES: bases ?? JSON.stringify({ api: withBase ?? NO_COMMIT }),
      APP: join(root, "app"),
      KORE: join(root, "kore.js"),
      PLAINTEXT_SCAN: "false",
      N1_RESULT: "success",
    }),
    stubs: {
      docker: `echo "manifest unknown" >&2; exit 1`,
      mise: `echo "mise $*" >> "$(dirname "$0")/../calls"`,
    },
    setup: (root) => {
      seed(root, {});
    },
  });
}

export function tagRun(body: string, publishedRange: string): StepRun {
  return runStep(body, STEPS.tag, {
    env: (root) => ({
      OUT: join(root, "out"),
      SHA: "4".repeat(40),
      PUBLISHED_RANGE: publishedRange,
    }),
    stubs: { mise: MISE, crane: CRANE("") },
    setup: (root) =>
      seed(root, {
        [`published-${"4".repeat(40)}`]: DIGEST,
        "published-main": DIGEST,
      }),
  });
}
