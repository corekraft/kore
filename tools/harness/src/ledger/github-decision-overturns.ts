// The owner's reopen or body edit of a decision that `decision default` closed (plan 18, #2265). Each owner
// action after the default records one decision.overturned, which the two-way digest marks and the flow
// ladder counts as a revert. A role runs under the owner's login, so a reopen or edit a role makes is told
// apart by the sender-lined comment that dates the same instant: the harness tags what it does. This file
// reads only the listings the caller gives it and keeps ids, numbers and times, never a body or a login.
import { readSender } from "../sender/index.js";
import { asRecord, when, type Raw } from "./github-gh.js";
import type { EventInput } from "./schema.js";

/** The command the default's sender line names: a comment under it that says Defaulted closed the decision. */
const DEFAULT_COMMAND = "decision default";
/** The line the default's closing comment opens its body with; an audit's line is Would default, which closes nothing. */
const DEFAULTED_LINE = "Defaulted: ";

/** One decision's listings the reader reads: its comments, its timeline events, and its body edits. */
export interface DecisionRead {
  readonly comments: readonly Raw[];
  /** The issue's timeline events; only a `reopened` event counts. */
  readonly events: readonly Raw[];
  /** The issue's user content edits, as GraphQL lists them: an editedAt time and the editor's login. */
  readonly edits: readonly Raw[];
}

const bodyOf = (c: Raw): string =>
  typeof c["body"] === "string" ? c["body"] : "";

/** Whether the comment is the one `decision default` posts when it closes the decision. */
const closesDecision = (body: string): boolean =>
  readSender(body)?.command === DEFAULT_COMMAND &&
  body.split("\n").some((line) => line.startsWith(DEFAULTED_LINE));

/** One owner action: its event id, and the time it happened. */
interface OwnerAction {
  readonly id: string;
  readonly at: string;
}

/**
 * The owner's reopens and body edits of a decision closed by the default, each with its time. A reopen or
 * an edit by any other login, or one dated when a sender-lined comment on the issue dates the same instant,
 * is not the owner's: the harness made it.
 */
function ownerActions(read: DecisionRead, owner: string): OwnerAction[] {
  const tagged = new Set(
    read.comments
      .filter((c) => readSender(bodyOf(c)) !== undefined)
      .map((c) => when(c["created_at"])),
  );
  const reopens = read.events.flatMap((e): OwnerAction[] => {
    const at = when(e["created_at"]);
    return e["event"] === "reopened" &&
      asRecord(e["actor"])["login"] === owner &&
      at !== undefined &&
      !tagged.has(at)
      ? [{ id: `event:${String(e["id"])}`, at }]
      : [];
  });
  const edits = read.edits.flatMap((e): OwnerAction[] => {
    const at = when(e["editedAt"]);
    return asRecord(e["editor"])["login"] === owner &&
      at !== undefined &&
      !tagged.has(at)
      ? [{ id: `edit:${at}`, at }]
      : [];
  });
  return [...reopens, ...edits];
}

/**
 * The decision.overturned events one decision's owner reopens and body edits record, in time order. A
 * decision not closed by `decision default` records nothing, and neither does an owner action dated before
 * the default. Each owner action after the default records one event, keyed by GitHub's event id or the
 * edit's time, so a re-read appends nothing new.
 */
export function decisionOverturnEvents(
  issue: number,
  read: DecisionRead,
  owner: string,
): EventInput[] {
  const defaults = read.comments
    .filter((c) => closesDecision(bodyOf(c)))
    .map((c) => when(c["created_at"]))
    .filter((at): at is string => at !== undefined);
  if (defaults.length === 0) {
    return [];
  }
  // GitHub's times share one format, so comparing them as text orders them in time.
  const defaultedAt = defaults.sort().at(-1) ?? "";
  return ownerActions(read, owner)
    .filter((action) => action.at > defaultedAt)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((action) => ({
      id: `github:decision.overturned:${action.id}`,
      source: "github",
      kind: "decision.overturned",
      occurredAt: action.at,
      number: issue,
    }));
}
