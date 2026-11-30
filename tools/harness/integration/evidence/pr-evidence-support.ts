// The fixtures the pr evidence end-to-end spec shares: a temporary git repository whose head
// branch forked from a base that has since moved, the runner that runs its real git and its
// commands, and the fakes for the two external services the command reaches, gh and the secret
// scanner (ADR 0098). Nothing here is a cluster.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { cleanGitEnv } from "../../src/testing/index.js";
import {
  ProcessRunner,
  nodeFileSystem,
  systemClock,
  systemIds,
  type CliDeps,
  type RunOptions,
  type RunResult,
  type Runner,
} from "../../src/runtime/index.js";

export const REPO = "corekraft/kore";
export const PR = 7;
/** A string the fake scanner flags. Built from parts so no scanner reads this file as a real secret. */
export const SECRET = ["PLANTED", "SECRET", "7f3a"].join("-");

const done = (code: number, stdout = "", stderr = ""): RunResult => ({
  code,
  stdout,
  stderr,
});

/** The pull request gh reports: its head and base commits, its labels, and its body as written. */
export interface PullRequest {
  head: string;
  base: string;
  labels: readonly string[];
  body: string;
}

/** One commit status posted through gh api. */
export interface Status {
  sha: string;
  context: string;
  state: string;
  description: string;
}

/** Answers the gh calls the evidence write and the judge's read make, from one pull request's state. */
export class FakeGh {
  /** The PR body as it now stands: `gh pr edit` replaces it, and the judge reads it back. */
  body: string;
  /** Each body `gh pr edit` was given, in order. */
  readonly edits: string[] = [];
  /** Each kore/evidence status posted through `gh api`, in order. */
  readonly statuses: Status[] = [];

  constructor(private readonly pr: PullRequest) {
    this.body = pr.body;
  }

  answer(args: readonly string[], input: string | undefined): RunResult {
    if (args[0] === "pr" && args[1] === "view") {
      return done(
        0,
        JSON.stringify({
          headRefOid: this.pr.head,
          baseRefOid: this.pr.base,
          body: this.body,
          labels: this.pr.labels.map((name) => ({ name })),
        }),
      );
    }
    if (args[0] === "pr" && args[1] === "edit") {
      this.body = input ?? "";
      this.edits.push(this.body);
      return done(0);
    }
    if (args[0] === "api") {
      return this.api(args);
    }
    return unanswered(args);
  }

  private api(args: readonly string[]): RunResult {
    const post = args.indexOf("POST");
    if (post >= 0) {
      const path = args[post + 1] ?? "";
      const fields = new Map<string, string>();
      for (let i = post + 2; i + 1 < args.length; i += 2) {
        if (args[i] === "-f") {
          const field = args[i + 1] ?? "";
          const at = field.indexOf("=");
          fields.set(field.slice(0, at), field.slice(at + 1));
        }
      }
      this.statuses.push({
        sha: path.split("/").at(-1) ?? "",
        context: fields.get("context") ?? "",
        state: fields.get("state") ?? "",
        description: fields.get("description") ?? "",
      });
      return done(0);
    }
    const commit = /\/commits\/([0-9a-f]+)\/statuses/.exec(args.at(-1) ?? "");
    if (commit?.[1] !== undefined) {
      const sha = commit[1];
      return done(
        0,
        JSON.stringify(
          this.statuses
            .filter((status) => status.sha === sha)
            .map((status, i) => ({
              context: status.context,
              state: status.state,
              description: status.description,
              created_at: `2026-11-29T00:00:${String(i).padStart(2, "0")}Z`,
            })),
        ),
      );
    }
    return unanswered(args);
  }
}

function unanswered(args: readonly string[]): RunResult {
  return done(1, "", `the fake gh has no answer for: gh ${args.join(" ")}`);
}

/** The scanner's answer to a body: a finding (exit 183, one JSON line) when the body holds the planted secret. */
function scan(body: string): RunResult {
  if (body.includes(SECRET)) {
    return done(
      183,
      `${JSON.stringify({ DetectorName: "FakeToken", Raw: SECRET })}\n`,
    );
  }
  return done(0);
}

/**
 * Runs real processes, except gh and the secret scanner, which answer from the fakes. Every real
 * process runs under a git environment with no GIT_* variable, so it cannot reach the checkout
 * a git hook is running in (fixture-git-env.spec.ts).
 */
export class RepoRunner implements Runner {
  private readonly real = new ProcessRunner();

  constructor(readonly gh: FakeGh) {}

  run(
    command: string,
    args: readonly string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    if (command === "gh") {
      return Promise.resolve(this.gh.answer(args, options.input));
    }
    if (command === "trufflehog") {
      return Promise.resolve(scan(options.input ?? ""));
    }
    return this.real.run(command, args, {
      ...options,
      env: options.env ?? cleanGitEnv(),
    });
  }
}

/** A temporary repository: a base branch that moved past the fork point of a feature branch. */
export interface Fixture {
  /** The repository the harness runs in; its origin names the GitHub repository. */
  root: string;
  /** A directory outside the repository, for the diagram file. */
  scratch: string;
  /** The fork point of the head: the merge base of the head and the base. */
  mergeBase: string;
  /** The base branch's tip, one commit past the fork point. */
  base: string;
  /** The feature branch's tip: the PR's head. */
  head: string;
  remove(): void;
}

const shell = new ProcessRunner();

async function git(cwd: string, args: readonly string[]): Promise<string> {
  const finished = await shell.run("git", args, { cwd, env: cleanGitEnv() });
  if (finished.code !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${finished.stderr.trim()}`);
  }
  return finished.stdout.trim();
}

function write(root: string, path: string, text: string): void {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

/** Commits every change in the working tree, and names the commit it made. */
async function commitAll(root: string, message: string): Promise<string> {
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-q", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
}

/** A repository on main, with an origin, and with no hook and no signing from the host's config. */
async function initRepo(root: string, scratch: string): Promise<void> {
  await git(root, ["init", "-q", "-b", "main"]);
  await git(root, ["config", "user.name", "Kore Test"]);
  await git(root, ["config", "user.email", "test@example.com"]);
  await git(root, ["config", "commit.gpgsign", "false"]);
  await git(root, ["config", "core.hooksPath", join(scratch, "no-hooks")]);
  await git(root, [
    "remote",
    "add",
    "origin",
    `https://github.com/${REPO}.git`,
  ]);
}

/** The feature branch's head: the greeting says "hello, world", and a test asserts it. */
async function commitFeature(root: string): Promise<string> {
  await git(root, ["checkout", "-q", "-b", "feature"]);
  write(
    root,
    "src/greeting.mjs",
    'export const greet = () => "hello, world";\n',
  );
  write(
    root,
    "tests/greeting.spec.mjs",
    [
      'import assert from "node:assert/strict";',
      'import { greet } from "../src/greeting.mjs";',
      'assert.equal(greet(), "hello, world");',
      "",
    ].join("\n"),
  );
  return commitAll(root, "feat(greeting): greet the world");
}

/** The base branch moves on past the fork point, so the merge base is not the base's tip. */
async function commitMoved(root: string): Promise<string> {
  await git(root, ["checkout", "-q", "main"]);
  write(root, "README.md", "A greeting module, with a moved readme.\n");
  return commitAll(root, "docs: move the readme");
}

/** The base, the feature branch and the moved base, with one untracked file the head must not see. */
export async function makeFixture(): Promise<Fixture> {
  const base = mkdtempSync(join(tmpdir(), "kore-evidence-"));
  const root = join(base, "repo");
  const scratch = join(base, "scratch");
  mkdirSync(root);
  mkdirSync(scratch);
  await initRepo(root, scratch);
  write(root, "src/greeting.mjs", 'export const greet = () => "hello";\n');
  write(root, "README.md", "A greeting module.\n");
  const mergeBase = await commitAll(root, "chore: start the greeting module");
  const head = await commitFeature(root);
  const tip = await commitMoved(root);
  write(root, "scratch.txt", "untracked: the head checkout must not see it\n");

  return {
    root,
    scratch,
    mergeBase,
    base: tip,
    head,
    remove: () => rmSync(base, { recursive: true, force: true }),
  };
}

/** The CLI's dependencies over a fixture: real clock, ids and filesystem, the given runner, captured output. */
export function depsFor(
  runner: Runner,
  fixture: Fixture,
  out: string[],
  err: string[],
): CliDeps {
  return {
    runner,
    clock: systemClock,
    fs: nodeFileSystem,
    ids: systemIds,
    root: () => Promise.resolve(fixture.root),
    bundleUrl: pathToFileURL(join(fixture.root, "skills", "bin", "harness.mjs"))
      .href,
    env: { PATH: process.env["PATH"] ?? "" },
    cwd: fixture.root,
    stdin: () => Promise.resolve(""),
    stdout: (text) => {
      out.push(text);
    },
    stderr: (text) => {
      err.push(text);
    },
  };
}
