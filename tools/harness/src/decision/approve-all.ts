// The untagged `approve all` on the owner-items issue (#1923; plan 18, #2260; ADR 0191): an approve for each
// open decision the decision inbox listed when the reply was written. The inbox block is read as the issue body
// stood at the reply's time, through the body's edit history, so a decision added to the inbox afterwards is never
// touched. Pure: it reads and writes no GitHub. The gh reads and the approvals are the command's
// (cli/decision-approve-all-commands.ts).
import { classifyDecisionReply, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { AnswerComment, AnswerInput } from "./answer.js";
import { INBOX_BLOCK } from "./inbox.js";

/** One edit of the owner-items body as GitHub keeps it: when it was made, and the body as it stood before it. */
export interface BodyEdit {
  readonly createdAt: string;
  /** The body before the edit; null when GitHub no longer holds it. */
  readonly diff: string | null;
}

/** An untagged approve all on the owner-items issue, with the time it was written. */
export interface ApproveAll {
  readonly at: string;
}

/** One page of the edit history, and the cursor of the page after it when GitHub reports one. */
export interface EditPage {
  readonly edits: BodyEdit[];
  readonly next: string | undefined;
}

/** The body an approve all's approve reply is read as: an owner's approve, made at the approve all's time. */
const APPROVE_REPLY = "approve";

/**
 * The owner-items body as it stood at `at`. It is `current` when no edit came after `at`; otherwise it is the
 * body before the first edit after `at`, since that edit's diff is the body just before it. Undefined when that
 * body is not in the history (its diff is null), or when `at` is not a time.
 */
export function bodyAt(
  current: string,
  edits: readonly BodyEdit[],
  at: string,
): string | undefined {
  const when = Date.parse(at);
  if (Number.isNaN(when)) {
    return undefined;
  }
  let next: BodyEdit | undefined;
  for (const edit of edits) {
    const made = Date.parse(edit.createdAt);
    if (
      made > when &&
      (next === undefined || made < Date.parse(next.createdAt))
    ) {
      next = edit;
    }
  }
  if (next === undefined) {
    return current;
  }
  return next.diff ?? undefined;
}

/**
 * The decision numbers the decision-inbox block lists, each once, in the order the block lists them: one line
 * per decision begins `- #<n> `. Undefined when the block's markers are missing or out of order, so the list
 * cannot be read.
 */
export function listedDecisionsOf(body: string): number[] | undefined {
  const start = `<!-- ${INBOX_BLOCK}:start -->`;
  const end = `<!-- ${INBOX_BLOCK}:end -->`;
  const from = body.indexOf(start);
  const to = body.indexOf(end);
  if (from === -1 || to === -1 || to < from) {
    return undefined;
  }
  const numbers: number[] = [];
  for (const line of body.slice(from + start.length, to).split("\n")) {
    const match = /^- #(\d+) /.exec(line);
    if (match?.[1] !== undefined) {
      numbers.push(Number(match[1]));
    }
  }
  return [...new Set(numbers)];
}

/**
 * The untagged approve all replies among a comment list, oldest first. A tagged comment is a session's post and
 * is never the owner's reply, so it is not an approve all, whatever its text says.
 */
export function approveAllsOf(
  comments: readonly AnswerComment[],
): ApproveAll[] {
  const found: ApproveAll[] = [];
  for (const comment of comments) {
    const reply = classifyDecisionReply(
      comment.body,
      OWNER_ITEMS_ISSUE,
      comment.at,
    );
    if (reply?.kind === "approve-all") {
      found.push({ at: reply.at });
    }
  }
  return found.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Splits the listed decisions into those still open, which an approve all acts on, and those no longer open,
 * which it skips. Each list is in ascending order, and each number appears once.
 */
export function targetsOf(
  listed: readonly number[],
  open: ReadonlySet<number>,
): { readonly targets: number[]; readonly skipped: number[] } {
  const sorted = [...new Set(listed)].sort((a, b) => a - b);
  return {
    targets: sorted.filter((issue) => open.has(issue)),
    skipped: sorted.filter((issue) => !open.has(issue)),
  };
}

/**
 * Whether the owner replied to a decision after an approve all was written. Such a reply is the decision's
 * answer, so the approve all does not overrule it. A tagged comment is no reply.
 */
export function repliedSince(
  comments: readonly AnswerComment[],
  issue: number,
  at: string,
): boolean {
  const when = Date.parse(at);
  return comments.some(
    (comment) =>
      classifyDecisionReply(comment.body, issue, comment.at) !== undefined &&
      Date.parse(comment.at) > when,
  );
}

/**
 * The decision's input with the approve all added as the owner's approve reply, at the approve all's time, after
 * the comments it already has. decideAnswer then closes the decision on its recommendation or option as an approve
 * does. The given input is left as it was.
 */
export function approvedInputOf(input: AnswerInput, at: string): AnswerInput {
  return {
    ...input,
    comments: [...input.comments, { body: APPROVE_REPLY, at }],
  };
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

const UNREADABLE_PAGE =
  "gh api graphql did not print the owner-items issue's userContentEdits page that the approve all reads: check gh auth status, then rerun the approve all.";

/** One edit node as GitHub prints it, or undefined when it has no time, since an edit with no time cannot be placed. */
function editOf(node: unknown): BodyEdit | undefined {
  if (!isObj(node) || typeof node["createdAt"] !== "string") {
    return undefined;
  }
  const diff = node["diff"];
  return {
    createdAt: node["createdAt"],
    diff: typeof diff === "string" ? diff : null,
  };
}

/**
 * One page of the owner-items issue's edit history, as `gh api graphql` prints it: its edits, and the cursor of the
 * next page when GitHub reports one. A page with no history, or an edit with no time, is refused with the next step.
 */
export function editPageOf(json: unknown): EditPage | string {
  const data = isObj(json) && isObj(json["data"]) ? json["data"] : undefined;
  const repository =
    data !== undefined && isObj(data["repository"])
      ? data["repository"]
      : undefined;
  const issue =
    repository !== undefined && isObj(repository["issue"])
      ? repository["issue"]
      : undefined;
  const history =
    issue !== undefined && isObj(issue["userContentEdits"])
      ? issue["userContentEdits"]
      : undefined;
  if (history === undefined || !Array.isArray(history["nodes"])) {
    return UNREADABLE_PAGE;
  }
  const edits: BodyEdit[] = [];
  for (const node of history["nodes"]) {
    const edit = editOf(node);
    if (edit === undefined) {
      return `gh api graphql printed an edit of the owner-items issue with no time, so the approve all cannot place it: check gh auth status, then rerun the approve all.`;
    }
    edits.push(edit);
  }
  const info = isObj(history["pageInfo"]) ? history["pageInfo"] : {};
  const cursor = info["endCursor"];
  const more = info["hasNextPage"] === true;
  return {
    edits,
    next:
      more && typeof cursor === "string" && cursor !== "" ? cursor : undefined,
  };
}
