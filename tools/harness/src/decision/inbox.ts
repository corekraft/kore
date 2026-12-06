import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import {
  numbersInboxOf,
  renderInbox,
  shorterInboxOf,
  type InboxItem,
} from "./inbox-render.js";
import {
  digestWindowStart,
  OWNER_ISSUE,
  windowDigest,
  type DigestSource,
  type TwoWayDigest,
} from "./inbox-digest.js";
import { inboxItemOf, type RouteFlags } from "./inbox-route.js";
import { mainHeadOf, type HeldBrief } from "./inbox-recheck.js";
import {
  openDecisions,
  readIssue,
  type Read,
  type ReadWhere,
} from "./inbox-open.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";

export const INBOX_BLOCK = "decision-inbox";
export const DIGEST_BLOCK = "two-way-digest";

function routeFlagsOf(input: DecisionInboxInput): RouteFlags {
  if (input.doubtToAdvisorOn === true) {
    return [
      input.charterOn === true,
      input.unreadableOn === true,
      input.noDefaultAdvisorOn === true,
      true,
    ];
  }
  if (input.noDefaultAdvisorOn === true) {
    return [input.charterOn === true, input.unreadableOn === true, true];
  }
  if (input.unreadableOn === true) {
    return [input.charterOn === true, true];
  }
  return input.charterOn === true ? [true] : [];
}

export interface DecisionInboxInput {
  readonly repo: string;
  readonly cwd: string;
  readonly owner: string;
  readonly now: string;
  readonly twoWayOn: boolean;
  readonly charterOn?: boolean;
  readonly unreadableOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtToAdvisorOn?: boolean;
  readonly recheckOn: boolean;
  readonly counterOn: boolean;
  readonly dryRun: boolean;
  readonly carriedOf?: ReadWhere["carriedOf"];
  readonly authored?: ReadWhere["authored"];
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
}

export interface InboxRun {
  readonly since: string;
  readonly inbox: string;
  readonly digest: TwoWayDigest;
  readonly held: readonly HeldBrief[];
  readonly written: boolean;
}

export type InboxOutcome =
  | { readonly ok: true; readonly run: InboxRun }
  | { readonly ok: false; readonly error: string };

async function openGraph(
  runner: Runner,
  repo: string,
): Promise<Read<IssueInput[]>> {
  try {
    return await readGraphIssues(runner, repo, { kind: "open" });
  } catch (error) {
    if (error instanceof GraphReadError) {
      return error.message;
    }
    throw error;
  }
}

async function readBoard(
  runner: Runner,
  input: DecisionInboxInput,
  main: string | undefined,
): Promise<
  Read<{ since: string; inbox: string; shorter: string[]; held: HeldBrief[] }>
> {
  const graph = await openGraph(runner, input.repo);
  if (typeof graph === "string") {
    return graph;
  }
  const decisions = await openDecisions(runner, input, graph, main);
  if (typeof decisions === "string") {
    return decisions;
  }
  const owner = await readIssue(runner, input, OWNER_ISSUE);
  if (typeof owner === "string") {
    return owner;
  }
  const items = decisions.open
    .map((decision) =>
      inboxItemOf(decision, input.twoWayOn, ...routeFlagsOf(input)),
    )
    .filter((item): item is InboxItem => item !== undefined);
  const view = {
    today: new Date(Date.parse(input.now)).toISOString().slice(0, 10),
    items,
    counterOn: input.counterOn,
  };
  return {
    since: digestWindowStart(owner.comments, input.owner, input.now),
    inbox: renderInbox(view),
    shorter: [...shorterInboxOf(view), numbersInboxOf(view)],
    held: decisions.held,
  };
}

export async function runDecisionInbox(
  runner: Runner,
  input: DecisionInboxInput,
): Promise<InboxOutcome> {
  if (Number.isNaN(Date.parse(input.now))) {
    return {
      ok: false,
      error: `The inbox time "${input.now}" is not an ISO 8601 time, so the digest window and the ages cannot be counted. Pass the current time, such as new Date().toISOString(), then rerun.`,
    };
  }
  let main: string | undefined;
  if (input.recheckOn) {
    const head = await mainHeadOf(runner, input.repo, input.cwd);
    if (!head.ok) {
      return { ok: false, error: head.error };
    }
    main = head.value;
  }
  const board = await readBoard(runner, input, main);
  if (typeof board === "string") {
    return { ok: false, error: board };
  }
  const digest = await windowDigest(runner, input, board.since);
  if (typeof digest === "string") {
    return { ok: false, error: digest };
  }
  const run = {
    since: board.since,
    inbox: board.inbox,
    held: board.held,
    digest,
  };
  if (input.dryRun) {
    return { ok: true, run: { ...run, written: false } };
  }
  const written = await writeIssueBlocks(
    runner,
    { repo: input.repo, issue: OWNER_ISSUE, cwd: input.cwd },
    [
      { name: DIGEST_BLOCK, content: digest.folded, shorter: digest.shorter },
      { name: INBOX_BLOCK, content: board.inbox, shorter: board.shorter },
    ],
  );
  if (!written.ok) {
    return { ok: false, error: written.error };
  }
  return { ok: true, run: { ...run, written: true } };
}
