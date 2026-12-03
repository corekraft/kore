import { homedir } from "node:os";
import { join } from "node:path";
import { GuardrailError, readInventory } from "../guardrail/index.js";
import {
  GuardJudgeError,
  callsInWindow,
  closeReplayWorktree,
  defaultDirs,
  judgeWith,
  markerInstant,
  openReplayWorktree,
  parseTranscript,
  readTranscripts,
  replayRule,
  scrubbed,
  type Judge,
  type Window,
  type WindowCall,
} from "../hook/index.js";
import {
  mainRoot,
  type CliDeps,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { replayHelp } from "./guardrail-replay-help.js";

const FAILED = 1;
const USAGE = 2;

const FORM =
  "harness guardrail replay --rule <rule> --old <ref> --new <ref> --since <date|UTC timestamp> [--until <date|UTC timestamp>]";

const REQUIRED = ["rule", "old", "new", "since"] as const;

interface Request {
  rule: string;
  old: string;
  new: string;
  window: Window;
}

interface Commits {
  old: string;
  new: string;
}

function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

function text(options: CommandContext["options"], key: string): string {
  const value = options[key];
  return typeof value === "string" ? value.trim() : "";
}

const notADate = (value: string, flag: string) =>
  `--${flag} "${value}" is not a date (YYYY-MM-DD) or a UTC timestamp (YYYY-MM-DDTHH:MM:SSZ), in the form of the Last retrospective marker`;

function windowOf(since: string, until: string): Window | string {
  const start = markerInstant(since);
  if (!Number.isFinite(start)) {
    return notADate(since, "since");
  }
  if (until === "") {
    return { since: start, until: Number.POSITIVE_INFINITY };
  }
  const end = markerInstant(until);
  return Number.isFinite(end)
    ? { since: start, until: end }
    : notADate(until, "until");
}

function requestOf(
  options: CommandContext["options"],
): Request | { error: string } {
  const missing = REQUIRED.find((name) => text(options, name) === "");
  if (missing !== undefined) {
    return { error: `Missing --${missing}; run \`${FORM}\`.` };
  }
  const window = windowOf(text(options, "since"), text(options, "until"));
  if (typeof window === "string") {
    return { error: window };
  }
  return {
    rule: text(options, "rule"),
    old: text(options, "old"),
    new: text(options, "new"),
    window,
  };
}

const notACommit = (ref: string) =>
  `${ref} is not a commit; name a git ref such as main, or a commit sha`;

async function commitOf(
  deps: CliDeps,
  root: string,
  ref: string,
): Promise<string | undefined> {
  const result = await deps.runner.run(
    "git",
    ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`],
    { cwd: root },
  );
  return result.code === 0 ? result.stdout.trim() : undefined;
}

async function commitsOf(
  deps: CliDeps,
  root: string,
  request: Request,
): Promise<Commits | { error: string }> {
  const old = await commitOf(deps, root, request.old);
  if (old === undefined) {
    return { error: notACommit(request.old) };
  }
  const next = await commitOf(deps, root, request.new);
  if (next === undefined) {
    return { error: notACommit(request.new) };
  }
  return { old, new: next };
}

const baseEnv = (deps: CliDeps) =>
  scrubbed({ PATH: deps.env["PATH"], HOME: deps.env["HOME"] });

const guardEnv = (deps: CliDeps, path: string): Record<string, string> => ({
  ...baseEnv(deps),
  CLAUDE_PROJECT_DIR: path,
  KORE_ROOT: path,
});

async function openJudge(
  context: CommandContext,
  root: string,
  sha: string,
  from: readonly string[],
  opened: string[],
): Promise<Judge> {
  const { deps } = context;
  const path = await openReplayWorktree(
    deps.runner,
    root,
    sha,
    `replay-${deps.ids.next()}`,
    baseEnv(deps),
  );
  opened.push(path);
  return judgeWith(
    deps.runner,
    join(path, "skills", "bin", "harness.mjs"),
    guardEnv(deps, path),
    { from, to: path },
  );
}

async function recordedCalls(
  deps: CliDeps,
  root: string,
  window: Window,
): Promise<WindowCall[]> {
  const home = deps.env["HOME"] || homedir();
  const dirs = await defaultDirs(deps.fs, deps.runner, root, home);
  const transcripts = (await readTranscripts(deps.fs, dirs)).map((session) =>
    parseTranscript(session.id, session.text),
  );
  return callsInWindow(transcripts, window, root);
}

async function replayOpened(
  context: CommandContext,
  request: Request,
  root: string,
  commits: Commits,
  opened: string[],
): Promise<number> {
  const { deps } = context;
  const from = [...new Set([root, (await mainRoot(deps)) ?? root])];
  const before = await openJudge(context, root, commits.old, from, opened);
  const after = await openJudge(context, root, commits.new, from, opened);
  const report = await replayRule({
    rule: request.rule,
    calls: await recordedCalls(deps, root, request.window),
    before,
    after,
  });
  const iso = (ms: number) =>
    Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  deps.stdout(
    `${JSON.stringify(
      {
        old: commits.old,
        new: commits.new,
        since: iso(request.window.since),
        until: iso(request.window.until),
        ...report,
      },
      null,
      2,
    )}\n`,
  );
  return 0;
}

async function closeAll(
  deps: CliDeps,
  root: string,
  paths: readonly string[],
): Promise<string[]> {
  const problems: string[] = [];
  for (const path of paths) {
    try {
      await closeReplayWorktree(deps.runner, root, path, baseEnv(deps));
    } catch (error) {
      if (!(error instanceof GuardJudgeError)) {
        throw error;
      }
      problems.push(error.message);
    }
  }
  return problems;
}

async function replayWith(
  context: CommandContext,
  request: Request,
  root: string,
  commits: Commits,
): Promise<number> {
  const { deps } = context;
  const opened: string[] = [];
  let code: number;
  try {
    code = await replayOpened(context, request, root, commits, opened);
  } catch (error) {
    if (!(error instanceof GuardJudgeError)) {
      throw error;
    }
    code = fail(context, error.message, FAILED);
  }
  const leftBehind = await closeAll(deps, root, opened);
  for (const message of leftBehind) {
    deps.stderr(`${message}\n`);
  }
  return leftBehind.length > 0 ? FAILED : code;
}

export const guardrailReplay: Command = {
  help: replayHelp,
  summary:
    "list the recorded calls one rule refused under an old ref and its new ref allows; read-only",
  options: {
    rule: "string",
    old: "string",
    new: "string",
    since: "string",
    until: "string",
  },
  async run(context) {
    const { deps } = context;
    const request = requestOf(context.options);
    if ("error" in request) {
      return fail(context, request.error, USAGE);
    }
    const root = await deps.root();
    let inventory;
    try {
      inventory = await readInventory((path) => deps.fs.readFile(path), root);
    } catch (error) {
      if (!(error instanceof GuardrailError)) {
        throw error;
      }
      return fail(context, error.message, FAILED);
    }
    if (!inventory.guardrails.some((g) => g.rule === request.rule)) {
      const names = inventory.guardrails.map((g) => g.rule).join(", ");
      return fail(
        context,
        `${request.rule} is not a guardrail rule; the inventory names ${names}`,
        USAGE,
      );
    }
    const commits = await commitsOf(deps, root, request);
    if ("error" in commits) {
      return fail(context, commits.error, USAGE);
    }
    return await replayWith(context, request, root, commits);
  },
};
