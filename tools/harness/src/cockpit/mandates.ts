export const UNDERCURRENT_REPO = "corekraft/undercurrent";

export interface Mandate {
  name: string;
  label: string | null;
  release: boolean;
}

export const MANDATES: readonly Mandate[] = [
  { name: "Undercurrent", label: "tier:now-1", release: true },
  { name: "feature flags", label: "product-app-flags", release: false },
  { name: "attachments", label: "mandate:attachments", release: false },
  { name: "identities", label: "tier:next-6", release: false },
  { name: "names", label: "tier:now-2", release: false },
  { name: "data", label: "tier:now-3", release: false },
  { name: "prod-path", label: "tier:now-4", release: false },
  { name: "agent runtime", label: "product-agent-runtime", release: false },
  { name: "products", label: "uc-products", release: false },
  { name: "lanes", label: "product-lanes", release: false },
];

export interface IssueCount {
  closed: number;
  total: number;
}

export interface OpenPulls {
  count: number;
  oldestCreatedAt: string | null;
}

export interface MandateSource {
  hasLabel(label: string): Promise<boolean | null>;
  issueCount(label: string): Promise<IssueCount | null>;
  openPulls(label: string): Promise<OpenPulls | null>;
  lastMergedAt(label: string): Promise<string | null>;
  branchHead(repo: string, branch: string): Promise<string | null>;
}

export interface MandateAnswers {
  labels: Record<string, boolean>;
  issues: Record<string, IssueCount>;
  pulls: Record<string, OpenPulls>;
  merged: Record<string, string>;
  heads: Record<string, string>;
}

export interface Release {
  nonprodCommit: string;
  mainHead: string;
  behind: boolean | "unknown";
}

export interface MandateRow {
  name: string;
  label: string;
  tickets: { closed: number | "unknown"; total: number | "unknown" };
  openPulls: number | "unknown";
  oldestOpenPullHours: number | "none" | "unknown";
  lastMergedAt: string;
  release?: Release;
}

export interface MandatesInput {
  source: MandateSource;
  observedAt: string;
  releaseCommit: string | null;
}

const UNKNOWN_TICKETS = { closed: "unknown", total: "unknown" } as const;
const MILLIS_PER_HOUR = 3_600_000;

export async function mandatesOf(input: MandatesInput): Promise<MandateRow[]> {
  const rows: MandateRow[] = [];
  for (const mandate of MANDATES) {
    rows.push(await rowOf(mandate, input));
  }
  return rows;
}

async function rowOf(
  mandate: Mandate,
  input: MandatesInput,
): Promise<MandateRow> {
  const { source } = input;
  const exists =
    mandate.label === null ? false : await source.hasLabel(mandate.label);
  const facts =
    mandate.label === null || exists !== true
      ? unknownFacts()
      : await factsOf(mandate.label, input);
  const row: MandateRow = {
    name: mandate.name,
    label: labelShownOf(mandate.label, exists),
    ...facts,
  };
  if (mandate.release) {
    const mainHead = await source.branchHead(UNDERCURRENT_REPO, "main");
    row.release = releaseOf(input.releaseCommit, mainHead);
  }
  return row;
}

function labelShownOf(label: string | null, exists: boolean | null): string {
  if (label === null) {
    return "pending";
  }
  return exists === false ? "unknown" : label;
}

function unknownFacts(): Omit<MandateRow, "name" | "label" | "release"> {
  return {
    tickets: { ...UNKNOWN_TICKETS },
    openPulls: "unknown",
    oldestOpenPullHours: "unknown",
    lastMergedAt: "unknown",
  };
}

async function factsOf(
  label: string,
  input: MandatesInput,
): Promise<Omit<MandateRow, "name" | "label" | "release">> {
  const { source, observedAt } = input;
  const issues = await source.issueCount(label);
  const pulls = await source.openPulls(label);
  const merged = await source.lastMergedAt(label);
  return {
    tickets: issues ?? { ...UNKNOWN_TICKETS },
    openPulls: pulls === null ? "unknown" : pulls.count,
    oldestOpenPullHours:
      pulls === null
        ? "unknown"
        : ageInHours(pulls.oldestCreatedAt, observedAt),
    lastMergedAt: merged ?? "unknown",
  };
}

function ageInHours(
  createdAt: string | null,
  observedAt: string,
): number | "none" {
  if (createdAt === null) {
    return "none";
  }
  const millis = Date.parse(observedAt) - Date.parse(createdAt);
  return Math.max(0, Math.floor(millis / MILLIS_PER_HOUR));
}

function releaseOf(
  releaseCommit: string | null,
  mainHead: string | null,
): Release {
  return {
    nonprodCommit: releaseCommit ?? "unknown",
    mainHead: mainHead ?? "unknown",
    behind:
      releaseCommit === null || mainHead === null
        ? "unknown"
        : releaseCommit !== mainHead,
  };
}
