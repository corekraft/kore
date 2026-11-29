// `lanes sync`'s planner: given GitHub's issues and PRs and the current bd
// items, return the bd writes that mirror GitHub into bd. Pure and add-only:
// it creates what bd lacks, adds the blocks edges that are missing, and closes
// what GitHub has closed. It never reopens, deletes, reprioritises or relabels
// an item. Plan 18 Step 3; the reference is ~/lanes/bd-sync.py.

import {
  FACTORY_DEPS,
  FACTORY_PRS,
  SKIP_PR_LABEL,
  expediteSet,
  isOwnerGated,
  issueDescription,
  laneOf,
  prDescription,
  prRefs,
  priorityOf,
} from "./placement.js";

export interface PlanIssue {
  number: number;
  title: string;
  state: "OPEN" | "CLOSED";
  labels: readonly string[];
  blockedBy: readonly { number: number; state: "OPEN" | "CLOSED" }[];
}

export interface PlanPr {
  number: number;
  title: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  body: string;
  labels: readonly string[];
  /** GitHub's mergeStateStatus, such as CLEAN, BEHIND or DIRTY. */
  mergeState: string;
}

/** A bd item as bd reports it: its status, priority, labels and the ids it depends on. */
export interface BdItem {
  id: string;
  status: string;
  priority: number;
  labels: readonly string[];
  dependsOn: readonly string[];
}

export interface LanesSyncInput {
  issues: readonly PlanIssue[];
  prs: readonly PlanPr[];
  bd: readonly BdItem[];
}

export interface CreateWrite {
  op: "create";
  id: string;
  title: string;
  priority: 0 | 1 | 2;
  labels: string[];
  externalRef: string;
  description: string;
}

/** A bd `blocks` edge: `blocker` blocks `blocked` (`bd dep add <blocked> <blocker>`). */
export interface BlocksWrite {
  op: "blocks";
  blocked: string;
  blocker: string;
}

export interface CloseWrite {
  op: "close";
  id: string;
  reason: string;
}

export type BdWrite = CreateWrite | BlocksWrite | CloseWrite;

/** The open GitHub graph, read once: the issues, the PRs and each PR's ticket. */
interface Graph {
  issues: readonly PlanIssue[];
  prs: readonly PlanPr[];
  /** Each open PR's ticket: the first `Refs`/`Closes`/`Fixes` issue that is open. */
  ticketOf: ReadonlyMap<number, number>;
  /** The lane of each open issue that has one. */
  laneOf: ReadonlyMap<number, string>;
}

const byText = (a: string, b: string): number => a.localeCompare(b);
const issueId = (number: number): string => `kore-${number}`;
const prId = (number: number): string => `kore-pr${number}`;

function graphOf(input: LanesSyncInput): Graph {
  const issues = input.issues.filter((i) => i.state === "OPEN");
  const prs = input.prs.filter(
    (p) => p.state === "OPEN" && !p.labels.includes(SKIP_PR_LABEL),
  );
  const open = new Set(issues.map((i) => i.number));
  const ticketOf = new Map<number, number>();
  for (const pr of prs) {
    const ticket = prRefs(pr.body).find((ref) => open.has(ref));
    if (ticket !== undefined) {
      ticketOf.set(pr.number, ticket);
    }
  }
  const lanes = new Map<number, string>();
  for (const issue of issues) {
    const lane = laneOf(issue.number, issue.labels);
    if (lane !== undefined) {
      lanes.set(issue.number, lane);
    }
  }
  return { issues, prs, ticketOf, laneOf: lanes };
}

/** The lane a PR joins: the factory's, or its ticket's. Undefined leaves it unplaced. */
function prLaneOf(graph: Graph, number: number): string | undefined {
  if (FACTORY_PRS.has(number)) {
    return "factory";
  }
  const ticket = graph.ticketOf.get(number);
  return ticket === undefined ? undefined : graph.laneOf.get(ticket);
}

function issueCreates(
  graph: Graph,
  expedite: ReadonlySet<number>,
): CreateWrite[] {
  return graph.issues.flatMap((item) => {
    const lane = graph.laneOf.get(item.number);
    if (lane === undefined) {
      return [];
    }
    const owner = isOwnerGated(item.labels);
    const labels = [`gh-${item.number}`];
    if (owner) {
      labels.push("owner-action");
    }
    if (item.labels.includes("live-proof")) {
      labels.push("live-proof");
    }
    return [
      {
        op: "create",
        id: issueId(item.number),
        title: `#${item.number} ${item.title}`,
        priority: priorityOf({
          pr: false,
          owner,
          expedite: expedite.has(item.number),
        }),
        labels: [`lane-${lane}`, ...labels.sort()],
        externalRef: `gh-${item.number}`,
        description: issueDescription(item.number, owner),
      },
    ];
  });
}

function prCreates(graph: Graph): CreateWrite[] {
  return graph.prs.flatMap((item) => {
    const lane = prLaneOf(graph, item.number);
    if (lane === undefined) {
      return [];
    }
    return [
      {
        op: "create",
        id: prId(item.number),
        title: `PR #${item.number} ${item.title}`,
        priority: priorityOf({ pr: true, owner: false, expedite: false }),
        labels: [`lane-${lane}`, `pr-${item.number}`, "pull-request"],
        externalRef: `gh-pr-${item.number}`,
        description: prDescription(item.number, item.mergeState),
      },
    ];
  });
}

/** Every blocks edge the open graph asks for, as (blocked, blocker) pairs of bd ids. */
function wantedEdges(graph: Graph): [string, string][] {
  const pairs: [string, string][] = [];
  for (const item of graph.issues) {
    for (const blocker of item.blockedBy) {
      if (blocker.state === "OPEN") {
        pairs.push([issueId(item.number), issueId(blocker.number)]);
      }
    }
    for (const dep of FACTORY_DEPS[item.number] ?? []) {
      pairs.push([issueId(item.number), dep]);
    }
  }
  for (const [pr, ticket] of graph.ticketOf) {
    pairs.push([issueId(ticket), prId(pr)]);
  }
  return pairs;
}

/** The blocks edges to add: both ends exist after this pass, and bd lacks the edge. */
function blockEdges(
  pairs: readonly [string, string][],
  present: ReadonlySet<string>,
  existing: ReadonlyMap<string, BdItem>,
): BlocksWrite[] {
  const seen = new Set<string>();
  const writes: BlocksWrite[] = [];
  for (const [blocked, blocker] of pairs) {
    const key = `${blocked}|${blocker}`;
    const has = existing.get(blocked)?.dependsOn.includes(blocker) ?? false;
    if (
      !seen.has(key) &&
      !has &&
      present.has(blocked) &&
      present.has(blocker)
    ) {
      seen.add(key);
      writes.push({ op: "blocks", blocked, blocker });
    }
  }
  return writes.sort(
    (a, b) => byText(a.blocked, b.blocked) || byText(a.blocker, b.blocker),
  );
}

/** The close reason for a bd PR item, or undefined when GitHub still has the PR open. */
function prCloseReason(
  input: LanesSyncInput,
  number: number,
): string | undefined {
  const pr = input.prs.find((p) => p.number === number);
  return pr === undefined || pr.state === "OPEN"
    ? undefined
    : `GitHub pr #${number} is ${pr.state.toLowerCase()}`;
}

/** The close reason for a bd issue item, or undefined when GitHub has it open or unknown. */
function issueCloseReason(
  input: LanesSyncInput,
  number: number,
): string | undefined {
  const issue = input.issues.find((i) => i.number === number);
  return issue?.state === "CLOSED"
    ? `GitHub issue #${number} is closed`
    : undefined;
}

/** The close reason for a bd item id: a `kore-pr<N>` PR or a `kore-<N>` issue. */
function closeReasonOf(input: LanesSyncInput, id: string): string | undefined {
  const pr = /^kore-pr(\d+)$/.exec(id);
  if (pr !== null) {
    return prCloseReason(input, Number(pr[1]));
  }
  const issue = /^kore-(\d+)$/.exec(id);
  return issue === null ? undefined : issueCloseReason(input, Number(issue[1]));
}

/** The close writes: an open bd item whose GitHub issue or PR has closed. */
function closeWrites(input: LanesSyncInput): CloseWrite[] {
  return input.bd.flatMap((item) => {
    if (item.status === "closed") {
      return [];
    }
    const reason = closeReasonOf(input, item.id);
    return reason === undefined ? [] : [{ op: "close", id: item.id, reason }];
  });
}

/** The bd writes that bring bd up to GitHub's open graph: creates, then edges, then closes. */
export function planSync(input: LanesSyncInput): BdWrite[] {
  const existing = new Map(input.bd.map((item) => [item.id, item]));
  const graph = graphOf(input);
  const expedite = expediteSet(graph.issues);
  const creates = [...issueCreates(graph, expedite), ...prCreates(graph)]
    .filter((c) => !existing.has(c.id))
    .sort((a, b) => byText(a.id, b.id));
  const present = new Set([...existing.keys(), ...creates.map((c) => c.id)]);
  const edges = blockEdges(wantedEdges(graph), present, existing);
  const closes = closeWrites(input).sort((a, b) => byText(a.id, b.id));
  return [...creates, ...edges, ...closes];
}
