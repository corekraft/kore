import type { Terminal } from "../terminal/index.js";
import { hostRowsOf, waitingOf, type WaitingItem } from "./factory-sources.js";

const RUN_URL = "https://github.com/corekraft/kore/actions/runs/";
const TIER_LIMIT = 20;
const TIER_PREFIX = "tier:";
const TIER_GROUPS = ["now", "next", "then", "later", "someday", "factory"];
const FAILED = new Set([
  "failure",
  "timed_out",
  "startup_failure",
  "action_required",
]);
const NO_VERDICT = new Set(["cancelled", "skipped"]);

export type EnvState = "up" | "down" | "unknown";

export interface MainRun {
  databaseId: number;
  status: string;
  conclusion: string | null;
  updatedAt: string;
}

export interface FactoryParts {
  observedAt: string;
  main: {
    headSha: string | null;
    fullRuns: readonly MainRun[];
    pushRuns: readonly MainRun[];
  };
  envs: { nonprod: EnvState; prod: EnvState };
  latestRelease: { tagName: string; publishedAt: string } | null;
  waiting: readonly WaitingItem[];
  totals: {
    openPulls: number;
    openPullsOver2h: number;
    merged24h: number;
    tierLabels: readonly { name: string; issues: { totalCount: number } }[];
  };
  terminals: readonly Terminal[];
  localHost: string;
}

export function hasVerdict(run: MainRun): boolean {
  return run.status === "completed" && !NO_VERDICT.has(run.conclusion ?? "");
}

function newestWithVerdictOf(runs: readonly MainRun[]): MainRun | undefined {
  return runs
    .filter(hasVerdict)
    .toSorted((a, b) => b.databaseId - a.databaseId)[0];
}

function passed(run: MainRun): boolean {
  return run.conclusion === "success";
}

function mainStateOf(full: MainRun | undefined, push: MainRun | undefined) {
  if ([full, push].some((run) => FAILED.has(run?.conclusion ?? ""))) {
    return "red";
  }
  const green =
    push !== undefined && passed(push) && (full === undefined || passed(full));
  return green ? "green" : "unknown";
}

function mainOf({ main, observedAt }: FactoryParts) {
  const full = newestWithVerdictOf(main.fullRuns);
  const push = newestWithVerdictOf(main.pushRuns);
  const idOf = (run?: MainRun) => (run ? String(run.databaseId) : null);
  const urlOf = (run?: MainRun) => (run ? `${RUN_URL}${run.databaseId}` : null);
  const completedAtOf = (run?: MainRun) => run?.updatedAt ?? null;
  return {
    state: mainStateOf(full, push),
    fullRun: idOf(full),
    pushRun: idOf(push),
    fullRunUrl: urlOf(full),
    pushRunUrl: urlOf(push),
    fullRunCompletedAt: completedAtOf(full),
    pushRunCompletedAt: completedAtOf(push),
    headSha: main.headSha?.slice(0, 8) ?? null,
    checkedAt: observedAt,
  };
}

function releaseOf({ latestRelease }: FactoryParts): string | null {
  if (latestRelease === null) {
    return null;
  }
  const { tagName, publishedAt } = latestRelease;
  return `${tagName} released ${publishedAt.slice(0, 10)}`;
}

function tiersOf(labels: FactoryParts["totals"]["tierLabels"]) {
  const groupOf = (tier: string) => {
    const at = TIER_GROUPS.indexOf(tier.split("-")[0]!);
    return at < 0 ? TIER_GROUPS.length : at;
  };
  return labels
    .filter(
      (label) =>
        label.name.startsWith(TIER_PREFIX) && label.issues.totalCount > 0,
    )
    .map((label) => ({
      tier: label.name.slice(TIER_PREFIX.length),
      open: label.issues.totalCount,
    }))
    .sort(
      (a, b) =>
        groupOf(a.tier) - groupOf(b.tier) ||
        a.tier.localeCompare(b.tier, "en", { numeric: true }),
    )
    .slice(0, TIER_LIMIT);
}

export function factoryRecordOf(parts: FactoryParts) {
  const waiting = waitingOf(parts.waiting);
  if (typeof waiting === "string") {
    return waiting;
  }
  const { totals } = parts;
  const record = {
    schemaVersion: 1,
    observedAt: parts.observedAt,
    main: mainOf(parts),
    envs: parts.envs,
    release: releaseOf(parts),
    owner: waiting.owner,
    totals: {
      openPulls: totals.openPulls,
      openPullsOver2h: totals.openPullsOver2h,
      merged24h: totals.merged24h,
      ticketsByTier: tiersOf(totals.tierLabels),
      terminals: hostRowsOf(parts.terminals, parts.localHost),
    },
  };
  const texts: [string, string][] = [
    ...waiting.titles.map((title, i): [string, string] => [
      `$.owner[${i}].text`,
      title,
    ]),
    ["$.release", record.release ?? ""],
    ...record.totals.ticketsByTier.map((each, i): [string, string] => [
      `$.totals.ticketsByTier[${i}].tier`,
      each.tier,
    ]),
    ...record.totals.terminals.map((each, i): [string, string] => [
      `$.totals.terminals[${i}].host`,
      each.host,
    ]),
  ];
  return { record, texts };
}
