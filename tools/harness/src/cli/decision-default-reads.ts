import {
  BRIEF_LABEL,
  type CarriedOf,
  type DecisionBrief,
  matchedByParts,
  matchedParts,
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  parseBrief,
  parseVerdict,
  parseWriterMarker,
  RESERVED_CATEGORIES,
  type DueDecision,
  unreadableVerdicts,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson, type Ledger } from "../ledger/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import { PAUSED_LABEL } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  authoredIssueView,
  carriedOfPort,
  type AuthoredView,
} from "./decision-carry.js";
import { ownerStopOf, type OwnerStop } from "./owner-stop-gate.js";

type Result<T> = { readonly value: T } | { readonly error: string };

export interface SkippedDecision {
  readonly issue: number;
  readonly reason: string;
}

export interface DueRead {
  readonly due: DueDecision[];
  readonly skipped: SkippedDecision[];
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

interface Comment {
  readonly login: string;
  readonly body: string;
  readonly at: string;
}

interface View {
  readonly createdAt: string;
  readonly comments: readonly Comment[];
}

export async function repoOf(context: CommandContext): Promise<Result<string>> {
  const view = await ghJson(context.deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  const name = text(obj(view)["nameWithOwner"]);
  return name === ""
    ? {
        error:
          "gh repo view printed no nameWithOwner for this checkout, so decision default cannot name its repository. Check gh auth status and the checkout's remote, then rerun.",
      }
    : { value: name };
}

export async function readOwnerStop(
  context: CommandContext,
  repo: string,
  owner: string,
): Promise<OwnerStop> {
  try {
    return await ownerStopOf(context, repo, owner);
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: error.message };
    }
    throw error;
  }
}

export async function readDueDecisions(
  context: CommandContext,
  repo: string,
  owner: string,
  now: string,
  {
    chains,
    charterOn = false,
    unreadableOn = false,
    trust,
  }: {
    readonly chains?: Pick<Ledger, "listOfKind"> | undefined;
    readonly charterOn?: boolean;
    readonly unreadableOn?: boolean;
    readonly trust: { readonly owner: string } | undefined;
  },
): Promise<Result<DueRead>> {
  const carriedOf =
    chains && carriedOfPort(context, repo, chains, unreadableOn, trust);
  const graph = await openGraph(context, repo);
  if ("error" in graph) {
    return graph;
  }
  const due: DueDecision[] = [];
  const skipped: SkippedDecision[] = [];
  const decisions = graph.value
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
  for (const decision of decisions) {
    const parsed = parseBrief(decision.body);
    if ("missing" in parsed) {
      const fields = parsed.missing
        .map((missing) => `${missing.field} (${missing.reason})`)
        .join("; ");
      skipped.push({
        issue: decision.number,
        reason: `its brief is not readable: ${fields}`,
      });
      continue;
    }
    const view = await readView(context, repo, decision.number, trust);
    if ("error" in view) {
      return view;
    }
    const read = await carryInto(
      dueOf({
        decision,
        parsed,
        view: view.value,
        owner,
        now,
        graph: graph.value,
        charterOn,
        unreadableOn,
      }),
      carriedOf,
    );
    if ("error" in read) {
      return read;
    }
    due.push(read.value);
  }
  return { value: { due, skipped } };
}

async function carryInto(
  due: DueDecision,
  carriedOf: CarriedOf | undefined,
): Promise<Result<DueDecision>> {
  const carried = await carriedOf?.(due.rule.issue);
  if (carried && "error" in carried) {
    return carried;
  }
  return {
    value: carried?.value
      ? { ...due, rule: { ...due.rule, carried: carried.value } }
      : due,
  };
}

async function openGraph(
  context: CommandContext,
  repo: string,
): Promise<Result<IssueInput[]>> {
  try {
    return {
      value: await readGraphIssues(context.deps.runner, repo, { kind: "open" }),
    };
  } catch (error) {
    if (error instanceof GraphReadError) {
      return { error: error.message };
    }
    throw error;
  }
}

function viewOf(authored: AuthoredView): View {
  return {
    createdAt: text(authored["createdAt"]),
    comments: authored.comments.map((comment) => ({
      login: comment.login,
      body: comment.body,
      at: comment.createdAt,
    })),
  };
}

async function readView(
  context: CommandContext,
  repo: string,
  number: number,
  trust: { readonly owner: string } | undefined,
): Promise<Result<View>> {
  if (trust !== undefined) {
    const authored = await authoredIssueView(
      context,
      repo,
      number,
      "createdAt",
      trust,
    );
    return "error" in authored ? authored : { value: viewOf(authored.value) };
  }
  const view = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "createdAt,comments",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  return {
    value: {
      createdAt: text(obj(view)["createdAt"]),
      comments: entries(obj(view)["comments"]).map((comment) => ({
        login: text(obj(comment["author"])["login"]),
        body: text(comment["body"]),
        at: text(comment["createdAt"]),
      })),
    },
  };
}

interface DueInput {
  readonly decision: IssueInput;
  readonly parsed: { readonly brief: DecisionBrief };
  readonly view: View;
  readonly owner: string;
  readonly now: string;
  readonly graph: readonly IssueInput[];
  readonly charterOn: boolean;
  readonly unreadableOn: boolean;
}

function dueOf({
  decision,
  parsed,
  view,
  owner,
  now,
  graph,
  charterOn,
  unreadableOn,
}: DueInput): DueDecision {
  return {
    rule: {
      issue: decision.number,
      now,
      postedAt: view.createdAt,
      body: decision.body,
      brief: parsed,
      paused:
        decision.labels.includes(PAUSED_DECISION_LABEL) ||
        decision.labels.includes(PAUSED_LABEL),
      comments: view.comments
        .filter((comment) => comment.login === owner)
        .map((comment) => ({
          body: comment.body,
          at: comment.at,
          issue: decision.number,
        })),
      matched: matchedByParts(
        matchedParts(decision.body, parsed.brief, charterOn),
        charterOn,
      ),
      ...(charterOn ? { charterOn } : {}),
      ...(unreadableOn ? { unreadableOn } : {}),
      ...(decision.labels.includes(ONE_WAY_WAIT_LABEL)
        ? { oneWayWait: true }
        : {}),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts: view.comments
        .map((comment) => comment.body)
        .filter(
          (body) =>
            parseVerdict(body) !== undefined ||
            unreadableVerdicts([body]).length > 0,
        ),
      author: parseWriterMarker(decision.body)?.session ?? "",
    },
    posted: view.comments.map((comment) => comment.body),
    graph,
  };
}
