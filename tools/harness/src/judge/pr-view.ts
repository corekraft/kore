import type { CommandContext } from "../runtime/index.js";
import { parsePrView, type PrComment, type PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { closingOf, type PrClosing } from "./none-evidence.js";
import { markerAuthorsOn } from "../marker-author/index.js";
import { parsePrComments } from "./pr-comments.js";
import { fixFor, PRECHECK, run } from "./pr-run.js";

const isRow = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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
  const author = (await markerAuthorsOn(context.deps.fs, root))
    ? await readAuthorOf(context, root, repo, pr)
    : undefined;
  return { ...view, author, comments, ...closingOf(out) };
}

async function readAuthorOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<PrView["author"]> {
  const done = await context.deps.runner.run(
    "gh",
    ["api", `repos/${repo}/pulls/${pr}`],
    { cwd: root },
  );
  return done.code === 0 ? userOf(done.stdout) : undefined;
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
