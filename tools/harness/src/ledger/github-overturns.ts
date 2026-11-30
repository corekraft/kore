// The owner's replies to advisor decisions (ADR 0120). An untagged comment by the owner's login,
// the first after an advisor decision on the same issue, records advisor.overturned. Only ids,
// issue numbers and times are kept: never a body or a login. The same comments carry the
// advisor's verdicts on evidence would-refuses, read in github-verdicts.ts.
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import { pages, when, type Raw } from "./github-gh.js";
import { APPROVED_MARKER, REFUSED_MARKER } from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { verdictEvents } from "./github-verdicts.js";
import type { EventInput } from "./schema.js";

/**
 * The role and command of the sender line a decision comment carries. The session is not
 * compared: any session of the role may decide.
 */
export interface DecisionSender {
  readonly role: string;
  readonly command: string;
}

/** The sender line decision-commands.ts posts an advisor's decision under: the decision make command. */
const ADVISOR_DECISION: DecisionSender = {
  role: "advisor",
  command: "decision make",
};

const bodyOf = (c: Raw): string =>
  typeof c["body"] === "string" ? c["body"] : "";

const isDecision = (body: string, decision: DecisionSender): boolean => {
  const sender = readSender(body);
  return (
    sender !== undefined &&
    sender.session?.role === decision.role &&
    sender.command === decision.command
  );
};

/** Untagged, by the owner's login, and not a marker the harness posts for an approval or a refusal. */
const isOwnersReply = (c: Raw, body: string, owner: string): boolean =>
  readSender(body) === undefined &&
  (c["user"] as Raw | undefined)?.["login"] === owner &&
  !body.startsWith(APPROVED_MARKER) &&
  !body.startsWith(REFUSED_MARKER);

/**
 * The overturns one issue's comments record, in time order: the owner's first untagged reply
 * after each comment whose sender line is `decision`. A tagged reply is never the owner's, and a
 * decision takes one overturn, so a second untagged reply before the next decision is not recorded.
 */
export function overturnEvents(
  issue: number,
  comments: Raw[],
  owner: string,
  decision: DecisionSender,
): EventInput[] {
  // GitHub's times share one format, so comparing them as text orders them in time.
  const timeOf = (c: Raw) => when(c["created_at"]) ?? "";
  const ordered = [...comments].sort((a, b) =>
    timeOf(a).localeCompare(timeOf(b)),
  );
  const out: EventInput[] = [];
  let open = false;
  for (const c of ordered) {
    const body = bodyOf(c);
    if (isDecision(body, decision)) {
      open = true;
      continue;
    }
    const at = when(c["created_at"]);
    if (!open || at === undefined || !isOwnersReply(c, body, owner)) {
      continue;
    }
    open = false;
    out.push({
      id: `github:advisor.overturned:${String(c["id"])}`,
      source: "github",
      kind: "advisor.overturned",
      occurredAt: at,
      number: issue,
      idea: `#${issue}`,
    });
  }
  return out;
}

/** One lap of the overturns pass, or as much of it as the overturns share of the poll's budget held (#2517). */
export interface OverturnLap {
  events: EventInput[];
  /** The last issue the lap finished, when it stopped short; unset once the lap finished, or when none finished and none had. */
  resume?: number;
  /** Why the lap stopped short, and where the next poll resumes. */
  warning?: string;
}

/** The issues of one lap: those after `after`, lowest number first, then round to `after` itself. */
function lapOf(issues: number[], after: number | undefined): number[] {
  const ordered = [...issues].sort((a, b) => a - b);
  return after === undefined
    ? ordered
    : [
        ...ordered.filter((n) => n > after),
        ...ordered.filter((n) => n <= after),
      ];
}

/**
 * The overturns recorded on each decided issue, read from its comments, and the advisor's
 * evidence verdicts the same comments carry (#2406). Each issue is listed
 * whole, not since a time, because the decision may be older than the poll's window; a listing
 * that fails returns its message, so the poll fails with its cause. The issues are read in one
 * lap, lowest number first, resuming after `after`: when the runner refuses a call because the
 * overturns share of the poll's budget is spent, the lap stops, keeps each issue it finished, and
 * names the last as where the next poll resumes (#2517).
 */
export async function fromOverturns(
  runner: Runner,
  repo: string,
  owner: string,
  issues: number[],
  after?: number,
): Promise<OverturnLap | string> {
  const lap = lapOf(issues, after);
  const out: EventInput[] = [];
  let resume = after;
  for (const [done, issue] of lap.entries()) {
    let comments: Raw[] | string;
    try {
      comments = await pages(
        runner,
        `api issues/${issue}/comments`,
        `repos/${repo}/issues/${issue}/comments`,
      );
    } catch (error) {
      if (!(error instanceof BudgetSpent)) {
        throw error;
      }
      const next =
        resume === undefined
          ? "The next poll starts the lap again"
          : `The next poll resumes after #${resume}`;
      return {
        events: out,
        ...(resume === undefined ? {} : { resume }),
        warning: `The overturns pass spent its share of the poll's gh request budget (${error.limit} calls) after ${done} of ${lap.length} decided issues. ${next}, so each decided issue's comments are read once a lap of a few polls.`,
      };
    }
    if (typeof comments === "string") {
      return comments;
    }
    out.push(
      ...overturnEvents(issue, comments, owner, ADVISOR_DECISION),
      ...verdictEvents(comments),
    );
    resume = issue;
  }
  return { events: out };
}

/**
 * The issue numbers the decision.made events name, each once, in the order first seen. A decision
 * records the issue it was posted on; one recorded before that carries none and is skipped.
 */
export function decisionIssues(events: { number?: number }[]): number[] {
  const numbers = new Set<number>();
  for (const event of events) {
    if (event.number !== undefined) {
      numbers.add(event.number);
    }
  }
  return [...numbers];
}
