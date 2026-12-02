import type { ProofStart } from "./proof-activation.js";

export const OPEN_PULL_REQUESTS_PER_LANE = 2;
export const OPEN_PULL_REQUESTS_PER_PRODUCT = 2;
export const APPROVED_UNLANDED_LIMIT = 4;
export const PROVISIONAL_DARK_LIMIT = 6;
export const DARK_LIMIT_PER_CAPACITY = 1.5;
export const CAPACITY_WINDOW_DAYS = 14;

const LANE_PREFIX = "plan18-";
const PRODUCT_PREFIX = "product-";
const DAY_MS = 86_400_000;

export interface ReviewFact {
  state: string;
  submittedAt: Date;
}

export interface PullRequestFacts {
  number: number;
  createdAt: Date;
  closedAt?: Date;
  issueLabels: string[];
  reviews: ReviewFact[];
}

export interface FlagFacts {
  flag: string;
  on: boolean;
}

export interface LimitsInput {
  asOf: Date;
  pulls: PullRequestFacts[];
  flags: FlagFacts[];
  proofs: ProofStart[];
}

export interface Figure {
  count: number;
  limit: number;
  binds: boolean;
}

export interface LaneFigure {
  lane: string;
  open: number;
  limit: number;
  binds: boolean;
}

export interface FlowLimits {
  lanes: LaneFigure[];
  approvedUnlanded: Figure;
  darkUnprovenFlags: Figure & { flags: string[] };
  proofCapacity: { proofsInWindow: number; perWeek: number | null };
  provisional: boolean;
}

const WEEKS_IN_WINDOW = CAPACITY_WINDOW_DAYS / 7;

const isOpenAt = (pull: PullRequestFacts, asOf: number): boolean =>
  pull.createdAt.getTime() <= asOf &&
  (pull.closedAt === undefined || pull.closedAt.getTime() > asOf);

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

const bindsAt = (count: number, limit: number): boolean => count >= limit;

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

const STAGES = [
  ["shape:decision", "decision"],
  ["shape:contract", "contract"],
  ["shape:impl", "implementation"],
  ["shape:live-proof", "live proof"],
  ["shape:activation", "activation"],
] as const;

export type ShapeStage = (typeof STAGES)[number][1];

export interface GroupFigure {
  group: string;
  basis: "product" | "lane";
  open: number;
  limit: number;
  binds: boolean;
}

export interface StageFigure {
  stage: ShapeStage;
  open: number;
}

export interface WipGroups {
  products: GroupFigure[];
  stages: StageFigure[];
  unstaged: number;
}

function groupsOf(pull: PullRequestFacts): string[] {
  const products = pull.issueLabels.filter((label) =>
    label.startsWith(PRODUCT_PREFIX),
  );
  return products.length > 0
    ? products
    : pull.issueLabels.filter((label) => label.startsWith(LANE_PREFIX));
}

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

export function wipGroupsOf({
  asOf,
  pulls,
}: Pick<LimitsInput, "asOf" | "pulls">): WipGroups {
  const at = asOf.getTime();
  const open = pulls.filter((pull) => isOpenAt(pull, at));
  return { products: productsOf(open), ...stagesOf(open) };
}
