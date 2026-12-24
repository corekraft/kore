import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import { asRecord, json, pages, when, type Raw } from "./github-gh.js";
import {
  decisionOverturnEvents,
  defaultedAt,
} from "./github-decision-overturns.js";
import {
  APPROVED_MARKER,
  REFUSED_MARKER,
  type CommentFilter,
} from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { verdictEvents } from "./github-verdicts.js";
import type { EventInput } from "./schema.js";

export interface DecisionSender {
  readonly role?: string;
  readonly command: string;
}

const ADVISOR_DECISION: DecisionSender = {
  role: "advisor",
  command: "decision make",
};

export const DEFAULT_DECISION: DecisionSender = {
  command: "decision default",
};

const bodyOf = (c: Raw): string =>
  typeof c["body"] === "string" ? c["body"] : "";

const isDecision = (body: string, decision: DecisionSender): boolean => {
  const sender = readSender(body);
  return (
    sender !== undefined &&
    (decision.role === undefined || sender.session?.role === decision.role) &&
    sender.command === decision.command
  );
};

const isOwnersReply = (c: Raw, body: string, owner: string): boolean =>
  readSender(body) === undefined &&
  (c["user"] as Raw | undefined)?.["login"] === owner &&
  !body.startsWith(APPROVED_MARKER) &&
  !body.startsWith(REFUSED_MARKER);

export function overturnEvents(
  issue: number,
  comments: Raw[],
  owner: string,
  decision: DecisionSender,
): EventInput[] {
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

export interface OverturnLap {
  events: EventInput[];
  resume?: number;
  warning?: string;
}

function lapOf(issues: number[], after: number | undefined): number[] {
  const ordered = [...issues].sort((a, b) => a - b);
  return after === undefined
    ? ordered
    : [
        ...ordered.filter((n) => n > after),
        ...ordered.filter((n) => n <= after),
      ];
}

const EDITS = 100;

const EDITS_QUERY = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { userContentEdits(first: ${EDITS}) { totalCount nodes { editedAt editor { login } } } } } }`;

async function editsOf(
  runner: Runner,
  repo: string,
  issue: number,
): Promise<Raw[] | string> {
  const [owner = "", name = ""] = repo.split("/");
  const answer = await json(runner, `api graphql issue #${issue} edits`, [
    "api",
    "graphql",
    "-f",
    `query=${EDITS_QUERY}`,
    "-f",
    `owner=${owner}`,
    "-f",
    `name=${name}`,
    "-F",
    `number=${issue}`,
  ]);
  if (typeof answer === "string") {
    return answer;
  }
  const connection = asRecord(
    asRecord(asRecord(asRecord(answer)["data"])["repository"])["issue"],
  )["userContentEdits"];
  const nodes = asRecord(connection)["nodes"];
  const totalCount = asRecord(connection)["totalCount"];
  if (!Array.isArray(nodes) || typeof totalCount !== "number") {
    return `gh api graphql did not print the body edits of issue #${issue}; the gh version may have changed its output.`;
  }
  if (totalCount > nodes.length) {
    return `Issue #${issue} has ${totalCount} body edits, more than the ${EDITS} one read holds, so the owner's edits cannot all be recorded. Edit the decision's body less, or raise EDITS in github-overturns.ts.`;
  }
  return nodes.map(asRecord);
}

async function defaultedOverturns(
  runner: Runner,
  repo: string,
  owner: string,
  issue: number,
  comments: Raw[],
): Promise<EventInput[] | string> {
  const events = await pages(
    runner,
    `api issues/${issue}/events`,
    `repos/${repo}/issues/${issue}/events`,
  );
  if (typeof events === "string") {
    return events;
  }
  const edits = await editsOf(runner, repo, issue);
  if (typeof edits === "string") {
    return edits;
  }
  return decisionOverturnEvents(issue, { comments, events, edits }, owner);
}

async function recordsOf(
  runner: Runner,
  repo: string,
  owner: string,
  issue: number,
  keep: CommentFilter,
): Promise<EventInput[] | string> {
  const listed = await pages(
    runner,
    `api issues/${issue}/comments`,
    `repos/${repo}/issues/${issue}/comments`,
  );
  if (typeof listed === "string") {
    return listed;
  }
  const comments = keep(listed, `the comments on issue #${issue}`);
  if (typeof comments === "string") {
    return comments;
  }
  const overturns =
    defaultedAt(comments) === undefined
      ? []
      : await defaultedOverturns(runner, repo, owner, issue, comments);
  if (typeof overturns === "string") {
    return overturns;
  }
  return [
    ...overturnEvents(issue, comments, owner, ADVISOR_DECISION),
    ...verdictEvents(comments),
    ...overturns,
  ];
}

export interface OverturnDeps {
  runner: Runner;
  repo: string;
  owner: string;
  keep: CommentFilter;
}

export async function fromOverturns(
  deps: OverturnDeps,
  issues: number[],
  after?: number,
): Promise<OverturnLap | string> {
  const { runner, repo, owner, keep } = deps;
  const lap = lapOf(issues, after);
  const out: EventInput[] = [];
  let resume = after;
  for (const [done, issue] of lap.entries()) {
    let found: EventInput[] | string;
    try {
      found = await recordsOf(runner, repo, owner, issue, keep);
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
    if (typeof found === "string") {
      return found;
    }
    out.push(...found);
    resume = issue;
  }
  return { events: out };
}

export function decisionIssues(events: { number?: number }[]): number[] {
  const numbers = new Set<number>();
  for (const event of events) {
    if (event.number !== undefined) {
      numbers.add(event.number);
    }
  }
  return [...numbers];
}
