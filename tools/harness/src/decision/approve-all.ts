import { classifyDecisionReply, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { AnswerComment, AnswerInput } from "./answer.js";
import { INBOX_BLOCK } from "./inbox.js";
import { authoredByOwner } from "./owner-reply.js";

export interface BodyEdit {
  readonly editedAt: string;
  readonly diff: string | null;
}

export interface ApproveAll {
  readonly at: string;
}

export interface EditPage {
  readonly edits: BodyEdit[];
  readonly next: string | undefined;
}

const APPROVE_REPLY = "approve";

export function bodyAt(
  edits: readonly BodyEdit[],
  at: string,
): string | undefined {
  const when = Date.parse(at);
  if (Number.isNaN(when)) {
    return undefined;
  }
  let latest: BodyEdit | undefined;
  for (const edit of edits) {
    const edited = Date.parse(edit.editedAt);
    if (
      edited <= when &&
      (latest === undefined || edited > Date.parse(latest.editedAt))
    ) {
      latest = edit;
    }
  }
  return latest?.diff ?? undefined;
}

const NUMBERS_LINE = /^#\d+(, #\d+)*$/;

export function listedDecisionsOf(body: string): number[] | undefined {
  const start = `<!-- ${INBOX_BLOCK}:start -->`;
  const end = `<!-- ${INBOX_BLOCK}:end -->`;
  const from = body.indexOf(start);
  const to = body.indexOf(end);
  if (from === -1 || to === -1 || to < from) {
    return undefined;
  }
  const numbers: number[] = [];
  for (const line of body.slice(from + start.length, to).split(/\r?\n/)) {
    const row = /^- #(\d+) /.exec(line)?.[1];
    if (row !== undefined) {
      numbers.push(Number(row));
    } else if (NUMBERS_LINE.test(line)) {
      for (const ref of line.matchAll(/#(\d+)/g)) {
        numbers.push(Number(ref[1]));
      }
    }
  }
  return [...new Set(numbers)];
}

export function approveAllsOf(
  comments: readonly AnswerComment[],
  owner: string,
): ApproveAll[] {
  const found: ApproveAll[] = [];
  for (const comment of comments) {
    if (!authoredByOwner(comment.login, owner)) {
      continue;
    }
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

export function repliedSince(
  comments: readonly AnswerComment[],
  issue: number,
  at: string,
  owner: string,
): boolean {
  const when = Date.parse(at);
  return comments.some(
    (comment) =>
      authoredByOwner(comment.login, owner) &&
      classifyDecisionReply(comment.body, issue, comment.at) !== undefined &&
      Date.parse(comment.at) > when,
  );
}

export function approvedInputOf(input: AnswerInput, at: string): AnswerInput {
  return {
    ...input,
    comments: [
      ...input.comments,
      { body: APPROVE_REPLY, at, login: input.owner },
    ],
  };
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

const UNREADABLE_PAGE =
  "gh api graphql did not print the owner-items issue's userContentEdits page that the approve all reads: check gh auth status, then rerun the approve all.";

function editOf(node: unknown): BodyEdit | undefined {
  if (!isObj(node) || typeof node["editedAt"] !== "string") {
    return undefined;
  }
  const diff = node["diff"];
  return {
    editedAt: node["editedAt"],
    diff: typeof diff === "string" ? diff : null,
  };
}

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
