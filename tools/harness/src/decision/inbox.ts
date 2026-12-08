import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { numbersInboxOf, renderInbox, shorterInboxOf } from "./inbox-render.js";
import {
  digestWindowStart,
  OWNER_ISSUE,
  windowDigest,
  type DigestSource,
  type TwoWayDigest,
} from "./inbox-digest.js";
import {
  boardItemsOf,
  incompleteLineOf,
  incompleteOf,
  runPagesOf,
  unreadableLineOf,
  withheldLineOf,
  type PageStateOf,
  type RouteFlags,
  type RunPageSummary,
} from "./inbox-pages.js";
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
  if (input.moneyOnlyOn === true) {
    return [
      input.charterOn === true,
      input.unreadableOn === true,
      input.noDefaultAdvisorOn === true,
      input.doubtToAdvisorOn === true,
      true,
    ];
  }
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
  readonly moneyOnlyOn?: boolean;
  readonly recheckOn: boolean;
  readonly counterOn: boolean;
  readonly dryRun: boolean;
  readonly carriedOf?: ReadWhere["carriedOf"];
  readonly authored?: ReadWhere["authored"];
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
  readonly pageState?: PageStateOf;
  readonly pageGateOn?: boolean;
}

export interface InboxRun extends Partial<RunPageSummary> {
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
  Read<{
    since: string;
    inbox: string;
    block: string;
    shorter: string[];
    held: HeldBrief[];
    pages: RunPageSummary;
  }>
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
  const gateOn = input.pageGateOn === true;
  const pages = await boardItemsOf(
    decisions.open,
    input.twoWayOn,
    routeFlagsOf(input),
    input.pageState,
    gateOn,
  );
  const incomplete = gateOn ? incompleteOf(pages.items) : [];
  const withheld = gateOn ? pages.withheld : [];
  const unreadable = gateOn ? pages.unreadable : [];
  const note = noteOf([
    withheldLineOf(withheld),
    unreadableLineOf(unreadable),
    incompleteLineOf(incomplete),
  ]);
  const view = {
    today: new Date(Date.parse(input.now)).toISOString().slice(0, 10),
    items: [...pages.items],
    counterOn: input.counterOn,
    withheld: withheld.length + unreadable.length + incomplete.length,
  };
  const kept = {
    ...view,
    items: pages.items.filter((item) => !incomplete.includes(item.issue)),
  };
  return {
    since: digestWindowStart(owner.comments, input.owner, input.now),
    inbox: `${renderInbox(view)}${note}`,
    block: `${renderInbox(kept)}${note}`,
    shorter: [...shorterInboxOf(kept), numbersInboxOf(kept)].map(
      (text) => `${text}${note}`,
    ),
    held: decisions.held,
    pages: runPagesOf(pages, gateOn, graph, decisions.held),
  };
}

function noteOf(lines: readonly (string | undefined)[]): string {
  return lines
    .flatMap((line) => (line === undefined ? [] : [`\n${line}`]))
    .join("");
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
    ...(input.pageState === undefined ? {} : board.pages),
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
      { name: INBOX_BLOCK, content: board.block, shorter: board.shorter },
    ],
  );
  if (!written.ok) {
    return { ok: false, error: written.error };
  }
  return { ok: true, run: { ...run, written: true } };
}
