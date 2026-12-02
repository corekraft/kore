// The decision inbox (plan 18, #2262; ADR 0191): writes the open owner decisions and the two-way digest into two
// marked blocks of the owner-items issue (#1923). It reads the open shape:decision issues through the graph reader
// and inbox-open.ts, routes each with inboxItemOf, and renders the inbox. With the inbox re-check on (#2232) a brief
// whose Resume state is stale against main is held back, not listed. The digest window and the digest come from
// inbox-digest.ts. Both blocks go in one block write. It never posts a comment: every gh call it makes is a read, and
// the write is the block writer's. Its side effects go only through the runner.
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { renderInbox, type InboxItem } from "./inbox-render.js";
import {
  digestWindowStart,
  OWNER_ISSUE,
  windowDigest,
  type DigestSource,
  type TwoWayDigest,
} from "./inbox-digest.js";
import { inboxItemOf } from "./inbox-route.js";
import { mainHeadOf, type HeldBrief } from "./inbox-recheck.js";
import { openDecisions, readIssue, type Read } from "./inbox-open.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";

/** The marked block of the owner-items issue the inbox is written into. */
export const INBOX_BLOCK = "decision-inbox";
/** The marked block of the owner-items issue the folded two-way digest is written into. */
export const DIGEST_BLOCK = "two-way-digest";

export interface DecisionInboxInput {
  /** The `owner/name` every gh call names. */
  readonly repo: string;
  /** The directory gh runs in; never decides the repository. */
  readonly cwd: string;
  /** The owner's login: the only author whose untagged comment starts the digest window. */
  readonly owner: string;
  /** The instant the inbox is read at, as an ISO 8601 time. */
  readonly now: string;
  /** Whether decision-two-way-check is on; with it off a two-way door routes one-way. */
  readonly twoWayOn: boolean;
  /** Whether decision-inbox-recheck is on; with it on a brief whose Resume state is stale against main is held back (#2232). */
  readonly recheckOn: boolean;
  /** Whether decision-inbox-counter is on; with it on each row shows its strongest counter-argument and challenger kind (#2636). */
  readonly counterOn: boolean;
  /** Renders and returns both blocks without writing them. */
  readonly dryRun: boolean;
  /** The digest's sources from the window's first day on, or the message that says why they cannot be read. */
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
}

export interface InboxRun {
  /** The digest window's first day, as YYYY-MM-DD. */
  readonly since: string;
  /** The inbox block's text. */
  readonly inbox: string;
  readonly digest: TwoWayDigest;
  /** The briefs the re-check held back from the inbox, each naming its researcher; empty when the re-check is off. */
  readonly held: readonly HeldBrief[];
  /** True when both blocks were written; false on a dry run. */
  readonly written: boolean;
}

export type InboxOutcome =
  | { readonly ok: true; readonly run: InboxRun }
  | { readonly ok: false; readonly error: string };

/** The open graph, or the message of the read that failed; a read error that is not the graph's is rethrown. */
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

/** The inbox text, the held briefs and the digest window's first day, read from GitHub, or the message that stops the read. */
async function readBoard(
  runner: Runner,
  input: DecisionInboxInput,
  main: string | undefined,
): Promise<Read<{ since: string; inbox: string; held: HeldBrief[] }>> {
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
    .map((decision) => inboxItemOf(decision, input.twoWayOn))
    .filter((item): item is InboxItem => item !== undefined);
  return {
    since: digestWindowStart(owner.comments, input.owner, input.now),
    inbox: renderInbox({
      today: new Date(Date.parse(input.now)).toISOString().slice(0, 10),
      items,
      counterOn: input.counterOn,
    }),
    held: decisions.held,
  };
}

/**
 * Runs the decision inbox (plan 18, #2262): reads the open decisions and the owner-items issue, renders the
 * inbox and the folded two-way digest of the window that starts at the owner's last untagged comment, and writes
 * both blocks of the owner-items issue in one block write. With the inbox re-check on (#2232), main's head is read
 * first and a stale brief is held back. A dry run renders and returns both without writing. A refusal returns its
 * message, and nothing is written.
 */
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
      { name: INBOX_BLOCK, content: board.inbox },
      { name: DIGEST_BLOCK, content: digest.folded, shorter: digest.shorter },
    ],
  );
  if (!written.ok) {
    return { ok: false, error: written.error };
  }
  return { ok: true, run: { ...run, written: true } };
}
