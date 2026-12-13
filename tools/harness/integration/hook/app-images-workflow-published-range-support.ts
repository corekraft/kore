import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanGitEnv } from "../../src/testing/index.js";
import { runStep } from "./app-images-workflow-support.js";
import type { StepRun } from "./app-images-workflow-support.js";

export const READ =
  "Read the published-range value from the vps overlay at the platform commit the caller pinned";
export const FIND = "Find the last published commit of each image";
export const TAG = "Tag each signed image published-main and published-sha";
export const EVAL =
  "Evaluate each image; a failing eval stops the run before any signature";
export const OVERLAY = "infra/environments/vps/environment.yaml";
export const KEY = "app-eval-published-range";
export const DIGEST = `sha256:${"a".repeat(64)}`;
export const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;
export const REF = "ghcr.io/corekraft/kore/api";
export const NO_COMMIT = "1".repeat(40);

export const overlay = (features: unknown): string =>
  JSON.stringify({ name: "vps", features });

export function outputOf(result: StepRun): string {
  const file = join(result.root, "github-output");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

export function readOverlay(
  body: string,
  write: (path: string) => void,
): StepRun {
  return runStep(body, READ, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup: (root) => {
      const path = join(root, OVERLAY);
      mkdirSync(dirname(path), { recursive: true });
      write(path);
    },
  });
}

export interface Commits {
  readonly older: string;
  readonly head: string;
}

function makeApp(app: string): Commits {
  mkdirSync(app, { recursive: true });
  const git = (...args: string[]): string => {
    const result = spawnSync(
      "git",
      [
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      {
        cwd: app,
        encoding: "utf8",
        env: cleanGitEnv({ ...process.env, HOME: app }),
      },
    );
    return result.stdout.trim();
  };
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "first");
  const older = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "second");
  return { older, head: git("rev-parse", "HEAD") };
}

const MISE = `[ "$1" = exec ] && shift
[ "$1" = -- ] && shift
exec "$@"`;

export interface Registry {
  readonly digests: Readonly<Record<string, string>>;
  readonly failWith?: string;
}

const CRANE = (failWith: string): string => `reg="$(dirname "$0")/../registry"
echo "crane $*" >> "$(dirname "$0")/../calls"
case "$1" in
  digest)
    want="\${2##*:}"
    found="$(awk -v t="$want" '$1 == t { print $2 }' "$reg")"
    if [ -z "$found" ]; then echo "${failWith}" >&2; exit 1; fi
    echo "$found";;
  ls) awk '{ print $1 }' "$reg";;
  tag) ;;
esac`;

export function findRun(
  body: string,
  publishedRange: string,
  registryOf: (commits: Commits) => Registry,
  failWith = "MANIFEST_UNKNOWN: manifest unknown",
): StepRun {
  let commits: Commits = { older: "", head: "" };
  return runStep(body, FIND, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      APP: join(root, "app"),
      SHA: commits.head,
      BASE: NO_COMMIT,
      PUBLISHED_RANGE: publishedRange,
    }),
    stubs: { mise: MISE, crane: CRANE(failWith) },
    setup: (root) => {
      commits = makeApp(join(root, "app"));
      writeFileSync(
        join(root, "registry"),
        Object.entries(registryOf(commits).digests)
          .map(([tag, digest]) => `${tag} ${digest}\n`)
          .join(""),
      );
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false })}\n`,
      );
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

export function evalRun(body: string, withBase: string | undefined): StepRun {
  return runStep(body, EVAL, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      SHA: "0".repeat(40),
      BASE: NO_COMMIT,
      APP: join(root, "app"),
      KORE: join(root, "kore.js"),
      PLAINTEXT_SCAN: "false",
    }),
    stubs: {
      docker: `echo "manifest unknown" >&2; exit 1`,
      mise: `echo "mise $*" >> "$(dirname "$0")/../calls"`,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
      );
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false })}\n`,
      );
      if (withBase !== undefined) {
        writeFileSync(join(root, "out", "api.base"), `${withBase}\n`);
      }
    },
  });
}

export function tagRun(body: string, publishedRange: string): StepRun {
  return runStep(body, TAG, {
    env: (root) => ({
      OUT: join(root, "out"),
      SHA: "4".repeat(40),
      PUBLISHED_RANGE: publishedRange,
    }),
    stubs: {
      mise: MISE,
      crane: `echo "crane $*" >> "$(dirname "$0")/../calls"
case "$1" in digest) echo "${DIGEST}";; esac`,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false })}\n`,
      );
    },
  });
}
