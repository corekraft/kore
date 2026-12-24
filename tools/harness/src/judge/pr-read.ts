import type { CommandContext } from "../runtime/index.js";
import { parsePrView, type PrComment, type PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { closingOf, type PrClosing } from "./none-evidence.js";
import { localApi } from "./local-api.js";
import type { Api } from "./manifest-source.js";
import { parsePrComments } from "./pr-comments.js";
import { readPrDiff, type PrDiff } from "./pr-diff.js";

const isRow = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function fixFor(rerun: string): string {
  return `Check \`gh auth status\` and the PR number, then rerun \`${rerun}\`.`;
}

const PRECHECK = "harness judge precheck <pr>";
const FIX = fixFor(PRECHECK);

export async function run(
  { deps }: CommandContext,
  root: string,
  args: readonly string[],
  pr: number,
  fix = FIX,
): Promise<string> {
  const done = await deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh ${args.slice(0, 2).join(" ")} failed for PR #${pr}: ${done.stderr.trim()}. ${fix}`,
    );
  }
  return done.stdout;
}

export async function gh(
  context: CommandContext,
  root: string,
  repo: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  return run(context, root, [...args, "--repo", repo], pr);
}

export async function readPr(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  rerun = PRECHECK,
): Promise<PrView & PrClosing> {
  const fix = fixFor(rerun);
  const out = await run(
    context,
    root,
    [
      "pr",
      "view",
      String(pr),
      "--json",
      "baseRefName,baseRefOid,body,closingIssuesReferences,commits,headRefOid,statusCheckRollup,title",
      "--repo",
      repo,
    ],
    pr,
    fix,
  );
  const view = parsePrView(out);
  if (view === undefined) {
    throw new JudgeError(`gh returned unreadable output for PR #${pr}. ${fix}`);
  }
  const comments = await readComments(context, root, repo, pr, fix);
  const author = await readAuthorOf(context, root, repo, pr, fix);
  return { ...view, author, comments, ...closingOf(out) };
}

async function readAuthorOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  fix: string,
): Promise<PrView["author"]> {
  const out = await run(
    context,
    root,
    ["api", `repos/${repo}/pulls/${pr}`],
    pr,
    fix,
  );
  return userOf(out);
}

function userOf(stdout: string): PrView["author"] {
  let read: unknown;
  try {
    read = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  const user = isRow(read) ? read["user"] : undefined;
  if (!isRow(user)) {
    return undefined;
  }
  const login = typeof user["login"] === "string" ? user["login"] : "";
  const type = typeof user["type"] === "string" ? user["type"] : "";
  return login === "" || type === "" ? undefined : { login, type };
}

async function readComments(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  fix: string,
): Promise<PrComment[]> {
  const out = await run(
    context,
    root,
    ["api", `repos/${repo}/issues/${pr}/comments`, "--paginate", "--slurp"],
    pr,
    fix,
  );
  const comments = parsePrComments(out);
  if (comments === undefined) {
    throw new JudgeError(
      `gh returned unreadable comments for PR #${pr}. ${fix}`,
    );
  }
  return comments;
}

export function readDiff(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  view: PrView,
): Promise<PrDiff> {
  return readPrDiff(context.deps.runner, {
    root,
    repo,
    pr,
    fix: FIX,
    commits: { base: view.baseSha, head: view.headSha },
  });
}

const READS_BY_RUN = new WeakMap<
  CommandContext,
  Map<string, Promise<string>>
>();

const FILE_AT_COMMIT = /^repos\/[^/]+\/[^/]+\/contents\/.+\?ref=[0-9a-f]+$/;

function readsOfRun(context: CommandContext): Map<string, Promise<string>> {
  const reads = READS_BY_RUN.get(context) ?? new Map<string, Promise<string>>();
  READS_BY_RUN.set(context, reads);
  return reads;
}

function runOnce(
  context: CommandContext,
  root: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  if (!args.some((arg) => FILE_AT_COMMIT.test(arg))) {
    return run(context, root, args, pr);
  }
  const reads = readsOfRun(context);
  const key = args.join("\u0000");
  const cached = reads.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const read = run(context, root, args, pr);
  reads.set(key, read);
  return read;
}

export function apiFor(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  local: boolean,
): Api {
  const viaGh: Api = (args) => runOnce(context, root, args, pr);
  return local
    ? localApi(context.deps.runner, root, repo, context.deps.env, viaGh)
    : viaGh;
}
