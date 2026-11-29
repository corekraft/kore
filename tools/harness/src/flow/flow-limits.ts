// The flow limits (plan 18, Flow limits): work in progress per stage against the limit it is held to, read as of one instant. Pure: the pull requests, the flags' on state, the counted proofs and the as-of time come in; nothing is read from GitHub, the flag files or the clock.
import type { ProofStart } from "./proof-activation.js";

/** A pull request holds at most this many open at once in each plan 18 topic lane (until product labels exist). */
export const OPEN_PULL_REQUESTS_PER_LANE = 2;
/** A product holds at most this many open pull requests at once (plan 18, Flow limits; #2171). */
export const OPEN_PULL_REQUESTS_PER_PRODUCT = 2;
/** At most this many pull requests approved but unlanded, across all lanes ("about 4", read exactly). */
export const APPROVED_UNLANDED_LIMIT = 4;
/** The dark unproven flag limit before any counted proof falls in the window; the provisional figure (plan 18). */
export const PROVISIONAL_DARK_LIMIT = 6;
/** The dark unproven flag limit, once measured: this many times the weekly proof capacity. */
export const DARK_LIMIT_PER_CAPACITY = 1.5;
/** The window weekly proof capacity is measured over: the trailing 14 days to as-of, the plan 18 baseline window. */
export const CAPACITY_WINDOW_DAYS = 14;

const LANE_PREFIX = "plan18-";
const PRODUCT_PREFIX = "product-";
const DAY_MS = 86_400_000;

/** One review of a pull request: its state, and when it was submitted. */
export interface ReviewFact {
  state: string;
  submittedAt: Date;
}

/** One pull request as the limits read it: its open and close times, the labels of the issues it refs, and its submitted reviews. */
export interface PullRequestFacts {
  number: number;
  createdAt: Date;
  /** The close or merge time, when it has closed. */
  closedAt?: Date;
  /** The labels of each issue the pull request refs: a lane is read from these, never from the pull request's own labels. */
  issueLabels: string[];
  reviews: ReviewFact[];
}

/** One manifest flag, and whether any environment overlay turns it on. */
export interface FlagFacts {
  flag: string;
  on: boolean;
}

export interface LimitsInput {
  asOf: Date;
  pulls: PullRequestFacts[];
  flags: FlagFacts[];
  /** Counted proofs (the flag domain's rule); only those recorded at or before as-of count. */
  proofs: ProofStart[];
}

/** One figure held to a limit: how many, the limit, and whether it binds (at or above the limit). */
export interface Figure {
  count: number;
  limit: number;
  binds: boolean;
}

/** One topic lane's open pull requests, against the per-lane limit. */
export interface LaneFigure {
  lane: string;
  open: number;
  limit: number;
  binds: boolean;
}

export interface FlowLimits {
  /** One row per plan18-* lane with an open pull request, in name order; empty when none is open in a lane. */
  lanes: LaneFigure[];
  approvedUnlanded: Figure;
  darkUnprovenFlags: Figure & { flags: string[] };
  /** Counted proofs in the trailing 14 days, and the weekly capacity from them: null when none, never 0. */
  proofCapacity: { proofsInWindow: number; perWeek: number | null };
  /** True when no counted proof falls in the window, so the dark limit is the provisional figure. */
  provisional: boolean;
}

const WEEKS_IN_WINDOW = CAPACITY_WINDOW_DAYS / 7;

/** Open at as-of: created by then, and not closed or merged by then. */
const isOpenAt = (pull: PullRequestFacts, asOf: number): boolean =>
  pull.createdAt.getTime() <= asOf &&
  (pull.closedAt === undefined || pull.closedAt.getTime() > asOf);

/** Approved at as-of: the latest review submitted by then is APPROVED. */
function isApprovedAt(pull: PullRequestFacts, asOf: number): boolean {
  let latest: ReviewFact | undefined;
  for (const review of pull.reviews) {
    const time = review.submittedAt.getTime();
    if (
      time <= asOf &&
      (latest === undefined || time > latest.submittedAt.getTime())
    ) {
      latest = review;
    }
  }
  return latest?.state === "APPROVED";
}

/** A limit binds at or above it: "at most N" allows N, and reaching N stops new work. */
const bindsAt = (count: number, limit: number): boolean => count >= limit;

/** One row per lane that has an open pull request, counting each pull request once per plan18-* label its linked issues carry. */
function lanesOf(openPulls: PullRequestFacts[]): LaneFigure[] {
  const counts = new Map<string, number>();
  for (const pull of openPulls) {
    const lanes = new Set(
      pull.issueLabels.filter((label) => label.startsWith(LANE_PREFIX)),
    );
    for (const lane of lanes) {
      counts.set(lane, (counts.get(lane) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([lane, open]) => ({
      lane,
      open,
      limit: OPEN_PULL_REQUESTS_PER_LANE,
      binds: bindsAt(open, OPEN_PULL_REQUESTS_PER_LANE),
    }));
}

/** The counted proofs recorded in the trailing 14 days to as-of, and the weekly capacity they give. */
function capacityOf(proofs: ProofStart[], asOf: number) {
  const from = asOf - CAPACITY_WINDOW_DAYS * DAY_MS;
  const proofsInWindow = proofs.filter((proof) => {
    const time = proof.at.getTime();
    return time >= from && time <= asOf;
  }).length;
  return proofsInWindow === 0
    ? { proofsInWindow, perWeek: null }
    : { proofsInWindow, perWeek: proofsInWindow / WEEKS_IN_WINDOW };
}

/** The flags off in every environment with no counted proof recorded by as-of, sorted by name. */
function darkFlagsOf(
  flags: FlagFacts[],
  proofs: ProofStart[],
  asOf: number,
): string[] {
  const proven = new Set(
    proofs
      .filter((proof) => proof.at.getTime() <= asOf)
      .map((proof) => proof.flag),
  );
  return flags
    .filter((flag) => !flag.on && !proven.has(flag.flag))
    .map((flag) => flag.flag)
    .sort((a, b) => a.localeCompare(b));
}

/** The work in progress per stage against its flow limit, as of one instant (plan 18, Flow limits). */
export function flowLimitsOf({
  asOf,
  pulls,
  flags,
  proofs,
}: LimitsInput): FlowLimits {
  const at = asOf.getTime();
  const open = pulls.filter((pull) => isOpenAt(pull, at));
  const approved = open.filter((pull) => isApprovedAt(pull, at)).length;
  const capacity = capacityOf(proofs, at);
  const darkLimit =
    capacity.perWeek === null
      ? PROVISIONAL_DARK_LIMIT
      : DARK_LIMIT_PER_CAPACITY * capacity.perWeek;
  const dark = darkFlagsOf(flags, proofs, at);
  return {
    lanes: lanesOf(open),
    approvedUnlanded: {
      count: approved,
      limit: APPROVED_UNLANDED_LIMIT,
      binds: bindsAt(approved, APPROVED_UNLANDED_LIMIT),
    },
    darkUnprovenFlags: {
      count: dark.length,
      limit: darkLimit,
      binds: bindsAt(dark.length, darkLimit),
      flags: dark,
    },
    proofCapacity: capacity,
    provisional: capacity.perWeek === null,
  };
}

/** The shape label of each stage of ADR 0192, in the order the stages are listed. */
const STAGES = [
  ["shape:decision", "decision"],
  ["shape:contract", "contract"],
  ["shape:impl", "implementation"],
  ["shape:live-proof", "live proof"],
  ["shape:activation", "activation"],
] as const;

export type ShapeStage = (typeof STAGES)[number][1];

/** One product's open pull requests, or one plan18-* lane's where a pull request falls back to it, against the per-product limit. */
export interface GroupFigure {
  group: string;
  /** "product" for a product-* label; "lane" for a plan18-* lane a pull request with no product label falls back to. */
  basis: "product" | "lane";
  open: number;
  limit: number;
  binds: boolean;
}

/** The open pull requests in one shape stage. */
export interface StageFigure {
  stage: ShapeStage;
  open: number;
}

export interface WipGroups {
  /** The product rows in name order, then the lane rows in name order. */
  products: GroupFigure[];
  /** The five stages of ADR 0192, in their order, each at zero when none is open. */
  stages: StageFigure[];
  /** The open pull requests whose linked issues carry none of the five stage labels; shape:dev-tooling is one of these. */
  unstaged: number;
}

/** The groups a pull request counts in: its product labels, or else its plan18-* lanes. */
function groupsOf(pull: PullRequestFacts): string[] {
  const products = pull.issueLabels.filter((label) =>
    label.startsWith(PRODUCT_PREFIX),
  );
  return products.length > 0
    ? products
    : pull.issueLabels.filter((label) => label.startsWith(LANE_PREFIX));
}

/** One row per product, then per lane, each with an open pull request, against the per-product limit. */
function productsOf(openPulls: PullRequestFacts[]): GroupFigure[] {
  const counts = new Map<string, number>();
  for (const pull of openPulls) {
    for (const group of new Set(groupsOf(pull))) {
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
  }
  const rank = (group: string) => (group.startsWith(PRODUCT_PREFIX) ? 0 : 1);
  return [...counts]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([group, open]) => ({
      group,
      basis: group.startsWith(PRODUCT_PREFIX) ? "product" : "lane",
      open,
      limit: OPEN_PULL_REQUESTS_PER_PRODUCT,
      binds: bindsAt(open, OPEN_PULL_REQUESTS_PER_PRODUCT),
    }));
}

/** The open pull requests in each stage, and those in none. */
function stagesOf(
  openPulls: PullRequestFacts[],
): Pick<WipGroups, "stages" | "unstaged"> {
  const counts = new Map<ShapeStage, number>(
    STAGES.map(([, stage]) => [stage, 0]),
  );
  let unstaged = 0;
  for (const pull of openPulls) {
    const stages = new Set(
      STAGES.filter(([label]) => pull.issueLabels.includes(label)).map(
        ([, stage]) => stage,
      ),
    );
    if (stages.size === 0) {
      unstaged += 1;
    }
    for (const stage of stages) {
      counts.set(stage, (counts.get(stage) ?? 0) + 1);
    }
  }
  return {
    stages: STAGES.map(([, stage]) => ({
      stage,
      open: counts.get(stage) ?? 0,
    })),
    unstaged,
  };
}

/** The work in progress per product and per shape stage, as of one instant (plan 18, Flow limits; ADR 0192; #2171). Each open pull request counts once in each product its linked issues name, falling back to its plan18-* lanes, and once in each stage its linked issues carry. */
export function wipGroupsOf({
  asOf,
  pulls,
}: Pick<LimitsInput, "asOf" | "pulls">): WipGroups {
  const at = asOf.getTime();
  const open = pulls.filter((pull) => isOpenAt(pull, at));
  return { products: productsOf(open), ...stagesOf(open) };
}
