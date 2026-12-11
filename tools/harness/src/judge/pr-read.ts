import type { CommandContext } from "../runtime/index.js";
import { parsePrView, type PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { closingOf, type PrClosing } from "./none-evidence.js";
import { localApi } from "./local-api.js";
import type { Api } from "./manifest-source.js";
import { readPrDiff, type PrDiff } from "./pr-diff.js";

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
      "baseRefName,baseRefOid,body,closingIssuesReferences,comments,commits,headRefOid,statusCheckRollup,title",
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
  return { ...view, ...closingOf(out) };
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

export function apiFor(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  local: boolean,
): Api {
  const viaGh: Api = (args) => run(context, root, args, pr);
  return local
    ? localApi(context.deps.runner, root, repo, context.deps.env, viaGh)
    : viaGh;
}
