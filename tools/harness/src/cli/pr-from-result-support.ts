import { vi } from "vitest";
import type { FileSystem, RunOptions, RunResult } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { fromResultCommand, type FromResultPorts } from "./pr-from-result.js";
import { sumOf } from "./pr-from-result-sum.js";

export const ROOT = "/repo";
export const TICKET = 9304;
export const BRANCH = "ticket-9304-result";
export const WT = `${ROOT}/.claude/worktrees/${BRANCH}`;
export const KORE_CLI = "tools/kore/dist/src/cli/cli.js";
export const KORE = `${ROOT}/${KORE_CLI}`;
export const RESULT = "/inputs/result-9304.json";
export const BASE = "4bee0b200f93f911e2d812d923476c4a3845a0cf";
export const RELAY = "apps/agent-runtime/image/relay.py";
export const RELAY_TEST = "apps/agent-runtime/image/test_relay.py";
export const DIGEST = sumOf(TICKET, BASE, [
  { path: RELAY, content: Buffer.alloc(0) },
  { path: RELAY_TEST, content: Buffer.alloc(0) },
]);
export const OTHER_DIGEST = "cd".repeat(32);
export const TITLE =
  "fix(agent-runtime): a caller above the connection limit of the sandbox relay can lose the 503 answer";
export const TICKET_URL = `https://github.com/corekraft/kore/issues/${TICKET}`;
export const PR_URL = "https://github.com/corekraft/kore/pull/88";
export const REPO = "corekraft/kore";
export const PR_LIST = `gh pr list --repo ${REPO} --head ${BRANCH} --state all --json number,url,state`;
export const ISSUE_JSON = `gh issue view ${TICKET} --repo ${REPO} --json title,url,body`;
export const PR_JSON = JSON.stringify([
  { number: 88, url: PR_URL, state: "OPEN" },
]);
export const FILES_SECTION = `## Files\n\n- \`${RELAY}\`\n- \`${RELAY_TEST}\`\n`;
export const TICKET_BODY = `Shape: impl\nSafety pattern: dark-launched\n\n${FILES_SECTION}`;
export const COMMIT = `node ${KORE} ticket-result commit ${RESULT} ${WT} --digest ${DIGEST} --message ${TITLE}\n\nCo-Authored-By: Claude <noreply@anthropic.com>`;
export const PUSH = `git push -u origin ${BRANCH}`;
export const UNPACK = `node ${KORE} ticket-result unpack ${RESULT} ${ROOT} ${WT}`;
export const RECORD = `${ROOT}/.kore/from-result/${BRANCH}`;
export const REMOVE = `git worktree remove --force ${WT}`;

export type Reply = RunResult | RunResult[];

export const ok = (stdout = ""): RunResult => ({ code: 0, stdout, stderr: "" });
export const fail = (stderr: string): RunResult => ({
  code: 1,
  stdout: "",
  stderr,
});

export function happyReplies(): Record<string, Reply> {
  return {
    "git fetch origin main": ok(),
    [`git merge-base --is-ancestor ${BASE} origin/main`]: ok(),
    [PR_LIST]: [ok("[]"), ok(PR_JSON)],
    [UNPACK]: ok(JSON.stringify({ digest: DIGEST, files: 2, named: [] })),
    trufflehog: ok(),
    [COMMIT]: ok(JSON.stringify({ commit: "f00ba4" })),
    [ISSUE_JSON]: ok(
      JSON.stringify({ title: TITLE, url: TICKET_URL, body: TICKET_BODY }),
    ),
    [`git rev-parse --verify --quiet refs/heads/${BRANCH}`]: fail(""),
    [`git switch -c ${BRANCH}`]: ok(),
    [PUSH]: ok(),
    [REMOVE]: ok(),
  };
}

export function contentOf(
  path: string,
  contents: Record<string, string>,
): Buffer {
  return Buffer.from(contents[path] ?? "");
}

export function resultText(
  paths: string[],
  ticket: unknown = TICKET,
  contents: Record<string, string> = {},
  digest?: string,
): string {
  const files = paths.map((path) => ({
    path,
    content: contentOf(path, contents),
  }));
  const sum = typeof ticket === "number" ? sumOf(ticket, BASE, files) : DIGEST;
  return JSON.stringify({
    ticket,
    base: BASE,
    digest: digest ?? sum,
    files: files.map((file) => ({
      path: file.path,
      mode: "100644",
      content: file.content.toString("base64"),
    })),
    named: [],
  });
}

export function runnerWith(replies: Record<string, Reply>) {
  const keys: string[] = [];
  const cwds = new Map<string, string | undefined>();
  const envs = new Map<string, Record<string, string> | undefined>();
  const run = vi.fn(
    async (
      command: string,
      args: readonly string[],
      options: RunOptions = {},
    ): Promise<RunResult> => {
      const key = [command, ...args].join(" ");
      keys.push(key);
      cwds.set(key, options.cwd);
      envs.set(key, options.env);
      const reply = replies[key] ?? replies[command];
      if (reply === undefined) {
        return { code: 99, stdout: "", stderr: `no fake reply for ${key}` };
      }
      if (!Array.isArray(reply)) {
        return reply;
      }
      const next = reply.length > 1 ? reply.shift() : reply[0];
      return (
        next ?? { code: 99, stdout: "", stderr: `empty replies for ${key}` }
      );
    },
  );
  return { run, keys, cwds, envs };
}

export interface FsOptions {
  paths: string[];
  present: string[];
  ticket?: unknown;
  records?: Record<string, string> | undefined;
  contents?: Record<string, string> | undefined;
  digest?: string | undefined;
}

export function fsWith({
  paths,
  present,
  ticket,
  records = {},
  contents = {},
  digest,
}: FsOptions) {
  const files = new Map([
    [RESULT, resultText(paths, ticket, contents, digest)],
    ...Object.entries(records),
  ]);
  for (const path of paths) {
    files.set(`${WT}/${path}`, contents[path] ?? "");
  }
  const existing = new Set([KORE, ...present]);
  return {
    readFile: vi.fn(async (path: string) => {
      const text = files.get(path);
      if (text === undefined) {
        throw new Error(`no fake file ${path}`);
      }
      return text;
    }),
    writeFile: vi.fn(async (path: string, content: string) => {
      files.set(path, content);
    }),
    remove: vi.fn(async (path: string) => {
      files.delete(path);
    }),
    exists: vi.fn(
      async (path: string) => existing.has(path) || files.has(path),
    ),
  } as unknown as FileSystem;
}

export type FakePorts = FromResultPorts & {
  openRun: ReturnType<typeof vi.fn>;
};

export function fakePorts(): FakePorts {
  return {
    repo: vi.fn(async () => REPO),
    openRun: vi.fn(async () => 0),
  };
}

export const SANDBOX_RUN = "run-9304-a";

export interface HarnessOptions {
  noSandboxRun?: boolean;
  sandboxRun?: string;
  paths?: string[];
  replies?: Record<string, Reply>;
  present?: string[];
  records?: Record<string, string>;
  ticket?: unknown;
  digest?: string;
  contents?: Record<string, string>;
  digestField?: string;
}

export function harness(options: HarnessOptions = {}) {
  const runner = runnerWith({
    ...happyReplies(),
    ...options.replies,
  });
  const fs = fsWith({
    paths: options.paths ?? [RELAY, RELAY_TEST],
    present: options.present ?? [],
    ticket: options.ticket,
    records: options.records,
    contents: options.contents,
    digest: options.digestField,
  });
  const port = fakePorts();
  const { context, out, err } = fakeContext({
    operand: RESULT,
    options: {
      ...(options.noSandboxRun === true
        ? {}
        : { "sandbox-run": options.sandboxRun ?? SANDBOX_RUN }),
      ...(options.digest === undefined ? {} : { digest: options.digest }),
    },
  });
  Object.assign(context.deps, {
    runner: { run: runner.run },
    fs,
    root: () => Promise.resolve(ROOT),
    cwd: ROOT,
  });
  return {
    run: () => fromResultCommand(port).run(context),
    runner,
    port,
    out,
    err,
    fs,
    context,
  };
}

export function depsFor(
  replies: Record<string, Reply> = {},
  present: string[] = [],
  records: Record<string, string> = {},
) {
  const runner = runnerWith(replies);
  const fs = fsWith({ paths: [RELAY], present, records });
  const { context } = fakeContext();
  Object.assign(context.deps, {
    runner: { run: runner.run },
    fs,
    root: () => Promise.resolve(ROOT),
    cwd: ROOT,
  });
  return { deps: context.deps, runner, fs };
}

export const unpacked = (keys: string[]): boolean =>
  keys.some((key) => key.includes("ticket-result unpack"));
export const committed = (keys: string[]): boolean =>
  keys.some((key) => key.includes("ticket-result commit"));
export const pushed = (keys: string[]): boolean =>
  keys.some((key) => key.startsWith("git push"));
