import { readSender } from "../sender/index.js";
import { asRecord, when, type Raw } from "./github-gh.js";
import type { EventInput } from "./schema.js";

const DEFAULT_COMMAND = "decision default";
const DEFAULTED_LINE = "Defaulted: ";
const TAG_WINDOW_MS = 5_000;

export interface DecisionRead {
  readonly comments: readonly Raw[];
  readonly events: readonly Raw[];
  readonly edits: readonly Raw[];
}

const bodyOf = (c: Raw): string =>
  typeof c["body"] === "string" ? c["body"] : "";

const closesDecision = (body: string): boolean =>
  readSender(body)?.command === DEFAULT_COMMAND &&
  body.split("\n").some((line) => line.startsWith(DEFAULTED_LINE));

export function defaultedAt(comments: readonly Raw[]): string | undefined {
  const defaults = comments
    .filter((c) => closesDecision(bodyOf(c)))
    .map((c) => when(c["created_at"]))
    .filter((at): at is string => at !== undefined);
  return defaults.sort().at(-1);
}

interface OwnerAction {
  readonly id: string;
  readonly at: string;
}

function ownerActions(read: DecisionRead, owner: string): OwnerAction[] {
  const tagged = read.comments
    .filter((c) => readSender(bodyOf(c)) !== undefined)
    .map((c) => Date.parse(when(c["created_at"]) ?? ""))
    .filter((t) => Number.isFinite(t));
  const isTagged = (at: string): boolean =>
    tagged.some((t) => Math.abs(t - Date.parse(at)) <= TAG_WINDOW_MS);
  const reopens = read.events.flatMap((e): OwnerAction[] => {
    const at = when(e["created_at"]);
    return e["event"] === "reopened" &&
      asRecord(e["actor"])["login"] === owner &&
      at !== undefined &&
      !isTagged(at)
      ? [{ id: `event:${String(e["id"])}`, at }]
      : [];
  });
  const edits = read.edits.flatMap((e): OwnerAction[] => {
    const at = when(e["editedAt"]);
    return asRecord(e["editor"])["login"] === owner &&
      at !== undefined &&
      !isTagged(at)
      ? [{ id: `edit:${at}`, at }]
      : [];
  });
  return [...reopens, ...edits];
}

export function decisionOverturnEvents(
  issue: number,
  read: DecisionRead,
  owner: string,
): EventInput[] {
  const closedAt = defaultedAt(read.comments);
  if (closedAt === undefined) {
    return [];
  }
  return ownerActions(read, owner)
    .filter((action) => action.at > closedAt)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((action) => ({
      id: `github:decision.overturned:${action.id}`,
      source: "github",
      kind: "decision.overturned",
      occurredAt: action.at,
      number: issue,
    }));
}
