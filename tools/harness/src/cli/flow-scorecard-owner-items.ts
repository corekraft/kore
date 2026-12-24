import { PAGES_BRANCH } from "../decision/index.js";
import { inert } from "../goal/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";

const LIMIT = 1000;
const OWNER_LABELS: readonly string[] = [
  "decision:one-way-wait",
  "ready-for-human",
];
const PAGE_NAME = /^(\d+)\.html$/;

export interface OwnerItemLine {
  readonly number: number;
  readonly title: string;
  readonly url: string;
}

export interface OwnerItemsWithoutPage {
  readonly count: number;
  readonly items: readonly OwnerItemLine[];
}

interface Listed {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly labels: readonly { readonly name: string }[];
}

interface Entry {
  readonly name: string;
}

function refusal(what: string): string {
  return `gh listed ${LIMIT} ${what}, the most one read takes, so the owner-items list could be short and nothing was written. Close or relabel some of those issues, or page the read in tools/harness/src/cli/flow-scorecard-owner-items.ts, then rerun.`;
}

function listOf<T>(value: unknown, what: string): T[] | string {
  if (typeof value === "string") {
    return value;
  }
  if (!Array.isArray(value)) {
    return `gh printed no list of ${what}, so nothing was written. Check gh auth status and gh --version, then rerun.`;
  }
  if (value.length >= LIMIT) {
    return refusal(what);
  }
  return value as T[];
}

const NOT_FOUND = /Not Found|404/;

function pagesFailure(cause: string): string {
  if (!NOT_FOUND.test(cause)) {
    return cause;
  }
  return `The owner-pages branch or its decisions directory is missing (gh answered Not Found). If the branch is missing, restore or create owner-pages. If only the decisions directory is missing, publish a first page with harness decision page publish. Then rerun.`;
}

const ownsLabel = (issue: Listed) =>
  issue.labels.some(({ name }) => OWNER_LABELS.includes(name));

function pagedNumbers(entries: readonly Entry[]): Set<number> {
  return new Set(
    entries
      .map((entry) => PAGE_NAME.exec(entry.name)?.[1])
      .filter((number): number is string => number !== undefined)
      .map(Number),
  );
}

export async function readPagedNumbers(
  runner: Runner,
  repo: string,
): Promise<Set<number> | string> {
  const entries = listOf<Entry>(
    await ghJson(runner, "decision pages on owner-pages", [
      "api",
      "--method",
      "GET",
      `repos/${repo}/contents/decisions?ref=${PAGES_BRANCH}`,
    ]),
    "decision pages",
  );
  if (typeof entries === "string") {
    return pagesFailure(entries);
  }
  return pagedNumbers(entries);
}

export interface OwnerLabelledItem {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly label: string;
}

export function ownerLabelOf(item: Listed): string {
  return (
    item.labels.find(({ name }) => OWNER_LABELS.includes(name))?.name ?? ""
  );
}

async function openIssuesWithLabel(
  runner: Runner,
  repo: string,
  label: string,
): Promise<Listed[] | string> {
  return listOf<Listed>(
    await ghJson(runner, "open owner items", [
      "issue",
      "list",
      "--repo",
      repo,
      "--state",
      "open",
      "--label",
      label,
      "--limit",
      String(LIMIT),
      "--json",
      "number,title,url,labels",
    ]),
    `open issues with the label ${label}`,
  );
}

export async function readOwnerLabelled(
  runner: Runner,
  repo: string,
): Promise<OwnerLabelledItem[] | { readonly error: string }> {
  const byNumber = new Map<number, Listed>();
  for (const label of OWNER_LABELS) {
    const issues = await openIssuesWithLabel(runner, repo, label);
    if (typeof issues === "string") {
      return { error: issues };
    }
    for (const issue of issues) {
      byNumber.set(issue.number, issue);
    }
  }
  return [...byNumber.values()]
    .filter((issue) => issue.number !== OWNER_ITEMS_ISSUE && ownsLabel(issue))
    .map((issue) => ({
      number: issue.number,
      title: issue.title,
      url: issue.url,
      label: ownerLabelOf(issue),
    }));
}

export async function readOwnerItemsWithoutPage(
  runner: Runner,
  repo: string,
): Promise<OwnerItemsWithoutPage | { readonly error: string }> {
  const labelled = await readOwnerLabelled(runner, repo);
  if (!Array.isArray(labelled)) {
    return labelled;
  }
  const paged = await readPagedNumbers(runner, repo);
  if (typeof paged === "string") {
    return { error: paged };
  }
  const items = labelled
    .filter((issue) => !paged.has(issue.number))
    .map(({ number, title, url }) => ({ number, title, url }))
    .sort((a, b) => a.number - b.number);
  return { count: items.length, items };
}

export function renderOwnerItems(
  found: OwnerItemsWithoutPage,
  shorter: boolean,
): string {
  const header = `Open owner items with no decision page: ${found.count === 0 ? "none." : found.count}`;
  if (found.count === 0) {
    return header;
  }
  const lines = shorter
    ? [`  - ${found.items.map(({ number }) => `#${number}`).join(", ")}`]
    : found.items.map(
        ({ number, title, url }) => `- #${number} ${inert(title)}: ${url}`,
      );
  return [header, ...lines].join("\n");
}
