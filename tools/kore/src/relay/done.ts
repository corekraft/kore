import { CommandError, type Runner } from "../runtime/index.js";
import { readHandoff } from "./handoff.js";

const REPOSITORY = "corekraft/kore";
const PROOF_LOGINS = ["kore-writer"];
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;
const SENDER_PREFIX = "sender: ";
const FINISH_LINE = "Finished by its agent with kore relay done.";

export interface FinishSliceInput {
  readonly slice: number;
  readonly repoRoot: string;
}

export type FinishSliceResult =
  | { readonly finished: true; readonly pr: number; readonly head: string }
  | {
      readonly finished: false;
      readonly missing: readonly string[];
      readonly reason: string;
    };

interface Comment {
  readonly author?: { readonly login?: string };
  readonly authorAssociation?: string;
  readonly body?: string;
  readonly url?: string;
}

interface Pull {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly headRefOid: string;
  readonly body: string;
  readonly comments: readonly Comment[];
}

interface IssueView {
  readonly title: string;
  readonly state: string;
}

interface Draft {
  readonly pull: Pull;
  readonly proof: Comment;
  readonly handoff: string;
}

function issueLink(slice: number): string {
  return `https://github.com/${REPOSITORY}/issues/${slice}`;
}

function retryText(slice: number): string {
  return `Nothing was posted or closed. Run kore relay done --slice ${slice} again after the fix.`;
}

async function gh(
  runner: Runner,
  args: readonly string[],
  repoRoot: string,
  slice: number,
  outcome: string,
): Promise<string> {
  try {
    const call = [...args, "--repo", REPOSITORY];
    return (await runner.run("gh", call, { cwd: repoRoot })).stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const command = `gh ${args.slice(0, 2).join(" ")}`;
    throw new Error(
      `${command} failed for issue ${slice}: ${error.message}. ${outcome}`,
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
    typeof value.state === "string"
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

function trusted(comment: Comment): boolean {
  return (
    TRUSTED.includes(comment.authorAssociation ?? "") ||
    PROOF_LOGINS.includes(comment.author?.login ?? "")
  );
}

function firstLine(comment: Comment): string {
  const lines = (comment.body ?? "").split(/\r?\n/).map((line) => line.trim());
  return (lines[0]?.startsWith(SENDER_PREFIX) ? lines[1] : lines[0]) ?? "";
}

function findProof(pull: Pull): Comment | undefined {
  return pull.comments.find(
    (comment) =>
      trusted(comment) &&
      PROOF_LINE.exec(firstLine(comment))?.[1] === pull.headRefOid,
  );
}

async function readIssue(
  runner: Runner,
  slice: number,
  repoRoot: string,
): Promise<IssueView> {
  const args = ["issue", "view", String(slice), "--json", "title,state"];
  const issue = parse(
    await gh(runner, args, repoRoot, slice, retryText(slice)),
  );
  if (!isIssue(issue)) {
    throw new Error(
      `gh printed no title or state for ${issueLink(slice)}. Run gh issue view ${slice} --json title,state to see its output. Nothing was posted or closed.`,
    );
  }
  return issue;
}

async function readMergedPull(
  runner: Runner,
  slice: number,
  repoRoot: string,
): Promise<Pull | undefined> {
  const args = [
    "pr",
    "list",
    "--state",
    "merged",
    "--base",
    "main",
    "--search",
    String(slice),
    "--limit",
    "50",
    "--json",
    "number,title,url,headRefOid,body,comments",
  ];
  const pulls = parse(
    await gh(runner, args, repoRoot, slice, retryText(slice)),
  );
  if (!Array.isArray(pulls) || !pulls.every(isPull)) {
    throw new Error(
      `gh printed no list of merged pull requests into main for ${issueLink(slice)}. Run gh pr list --state merged --base main --search ${slice} to see its output. Nothing was posted or closed.`,
    );
  }
  return pulls.find((item) =>
    item.body.split(/\r?\n/).some((line) => line.trim() === `Refs #${slice}`),
  );
}

function missingParts(
  slice: number,
  issue: IssueView,
  pull: Pull | undefined,
  proof: Comment | undefined,
  handoff: string | undefined,
): { missing: string[]; reasons: string[] } {
  const missing: string[] = [];
  const reasons: string[] = [];
  if (!pull) {
    missing.push("merge", "proof");
    reasons.push(
      `No merged pull request into main has the line Refs #${slice}. Wait until the judge merges it, then run kore relay done --slice ${slice} again.`,
    );
  } else if (!proof) {
    missing.push("proof");
    reasons.push(
      `Pull request "${pull.title}" (${pull.url}) is merged at head ${pull.headRefOid}, with no runtime proof of that head. Post a comment whose first line is Runtime proof of head ${pull.headRefOid}, then run kore relay done --slice ${slice} again.`,
    );
  }
  if (handoff === undefined) {
    missing.push("handoff");
    reasons.push(
      `No handoff is kept for "${issue.title}" (${issueLink(slice)}). Keep the handoff of this turn, 1,000 characters at most, then run kore relay done --slice ${slice} again.`,
    );
  }
  return { missing, reasons };
}

async function publish(
  runner: Runner,
  slice: number,
  repoRoot: string,
  draft: Draft,
): Promise<void> {
  const { pull, proof, handoff } = draft;
  const body = [
    `${FINISH_LINE} The merge, the runtime proof and the handoff were checked.`,
    "",
    `Merged pull request "${pull.title}": ${pull.url}`,
    `Runtime proof: ${proof.url ?? pull.url}`,
    `Head commit: ${pull.headRefOid}`,
    "",
    "Handoff:",
    handoff,
  ].join("\n");
  await gh(
    runner,
    ["issue", "comment", String(slice), "--body", body],
    repoRoot,
    slice,
    retryText(slice),
  );
  await gh(
    runner,
    ["issue", "close", String(slice), "--reason", "completed"],
    repoRoot,
    slice,
    `The comment is posted and the issue is still open. Run kore relay done --slice ${slice} again: it posts a second comment.`,
  );
}

export async function finishSlice(
  input: FinishSliceInput,
  runner: Runner,
): Promise<FinishSliceResult> {
  const { slice, repoRoot } = input;
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is the whole number of its issue, not ${slice}. Pass the number in the issue's link.`,
    );
  }
  const issue = await readIssue(runner, slice, repoRoot);
  if (issue.state !== "OPEN") {
    throw new Error(
      `"${issue.title}" (${issueLink(slice)}) is ${issue.state.toLowerCase()}, not open. Nothing was posted or closed. Check it with gh issue view ${slice}.`,
    );
  }
  const pull = await readMergedPull(runner, slice, repoRoot);
  const proof = pull && findProof(pull);
  const handoff = await readHandoff(repoRoot, slice, issue.title);
  if (!pull || !proof || handoff === undefined) {
    const { missing, reasons } = missingParts(
      slice,
      issue,
      pull,
      proof,
      handoff,
    );
    return { finished: false, missing, reason: reasons.join(" ") };
  }
  await publish(runner, slice, repoRoot, { pull, proof, handoff });
  return { finished: true, pr: pull.number, head: pull.headRefOid };
}
