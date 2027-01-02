import { CommandError, type Runner } from "../runtime/index.js";

const REPOSITORY = "corekraft/kore";

export interface Comment {
  readonly author?: { readonly login?: string };
  readonly authorAssociation?: string;
  readonly body?: string;
  readonly url?: string;
  readonly createdAt?: string;
}

export interface Pull {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly headRefOid: string;
  readonly body: string;
  readonly comments: readonly Comment[];
}

export interface IssueView {
  readonly title: string;
  readonly state: string;
  readonly stateReason: string | null;
  readonly comments: readonly Comment[];
}

export interface Target {
  readonly runner: Runner;
  readonly repoRoot: string;
  readonly slice: number;
  readonly subject: string;
}

export function issueLink(slice: number): string {
  return `https://github.com/${REPOSITORY}/issues/${slice}`;
}

export function retryText(slice: number): string {
  return `Nothing was posted or closed. Run kore relay done --slice ${slice} again after the fix.`;
}

export async function gh(
  target: Target,
  args: readonly string[],
  outcome: string,
): Promise<string> {
  return run(target, [...args, "--repo", REPOSITORY], args, outcome);
}

async function run(
  target: Target,
  call: readonly string[],
  args: readonly string[],
  outcome: string,
): Promise<string> {
  try {
    const result = await target.runner.run("gh", call, {
      cwd: target.repoRoot,
    });
    return result.stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const command = `gh ${args.slice(0, 2).join(" ")}`;
    throw new Error(
      `${command} failed for ${target.subject}: ${error.message}. ${outcome}`,
    );
  }
}

function parse(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

function isIssue(value: unknown): value is IssueView {
  return (
    typeof value === "object" &&
    value !== null &&
    "title" in value &&
    typeof value.title === "string" &&
    "state" in value &&
    typeof value.state === "string" &&
    "stateReason" in value &&
    (value.stateReason === null || typeof value.stateReason === "string") &&
    "comments" in value &&
    Array.isArray(value.comments)
  );
}

function isPull(value: unknown): value is Pull {
  return (
    typeof value === "object" &&
    value !== null &&
    "number" in value &&
    typeof value.number === "number" &&
    "title" in value &&
    typeof value.title === "string" &&
    "url" in value &&
    typeof value.url === "string" &&
    "headRefOid" in value &&
    typeof value.headRefOid === "string" &&
    "body" in value &&
    typeof value.body === "string" &&
    "comments" in value &&
    Array.isArray(value.comments)
  );
}

export async function readIssue(target: Target): Promise<IssueView> {
  const args = [
    "issue",
    "view",
    String(target.slice),
    "--json",
    "title,state,stateReason,comments",
  ];
  const issue = parse(await gh(target, args, retryText(target.slice)));
  if (!isIssue(issue)) {
    throw new Error(
      `gh printed no title, state or comments for ${issueLink(target.slice)}. Run gh issue view ${target.slice} --json title,state,stateReason,comments to see its output. Nothing was posted or closed.`,
    );
  }
  return issue;
}

export async function readReopenTimes(target: Target): Promise<number[]> {
  const path = `repos/${REPOSITORY}/issues/${target.slice}/events`;
  const args = [
    "api",
    path,
    "--paginate",
    "--jq",
    '.[] | select(.event == "reopened") | .created_at',
  ];
  const stdout = await run(target, args, args, retryText(target.slice));
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => Date.parse(line));
}

export async function readMergedPull(
  target: Target,
): Promise<Pull | undefined> {
  const args = [
    "pr",
    "list",
    "--state",
    "merged",
    "--base",
    "main",
    "--search",
    String(target.slice),
    "--limit",
    "50",
    "--json",
    "number,title,url,headRefOid,body,comments",
  ];
  const pulls = parse(await gh(target, args, retryText(target.slice)));
  if (!Array.isArray(pulls) || !pulls.every(isPull)) {
    throw new Error(
      `gh printed no list of merged pull requests into main for ${issueLink(target.slice)}. Run gh pr list --state merged --base main --search ${target.slice} to see its output. Nothing was posted or closed.`,
    );
  }
  return pulls.find((item) =>
    item.body
      .split(/\r?\n/)
      .some((line) => line.trim() === `Refs #${target.slice}`),
  );
}
