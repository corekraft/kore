import { matchesGlob } from "node:path";
import type { Charter } from "../kb/index.js";
import type { CrossDomainRow } from "./cross-domain.js";
import type { ProductRow } from "./table.js";

const PRODUCT = "product-";
const NONE = "none";
const TRAILER = /^(?:Refs|Closes|Fixes) #(\d+)[ \t\r]*$/gm;
const NO_LINK =
  "the body links no issue: add a Refs #<n> line that names the issue, then rerun";

export interface Owner {
  name: string;
  owns: readonly string[];
}

export interface OutsidePath {
  path: string;
  owners: string[];
}

export type ProductLabel =
  | { status: "unlabelled" }
  | { status: "several"; labels: string[] }
  | { status: "one"; slug: string };

export type LinkedIssue =
  | { status: "none" }
  | { status: "several"; numbers: number[] }
  | { status: "one"; number: number; labels: readonly string[] };

export interface PrPathsInput {
  pr: number;
  linked: LinkedIssue;
  changed: readonly string[];
  rows: readonly ProductRow[];
  owners: readonly Owner[];
}

export interface PrPathsReport {
  pr: number;
  issue?: number | undefined;
  product?: string | undefined;
  reason?: string | undefined;
  checked: number;
  outside: OutsidePath[];
}

export function linkedIssuesOf(body: string): number[] {
  const numbers = [...body.matchAll(TRAILER)].map((match) => Number(match[1]));
  return [...new Set(numbers)];
}

export function productLabelOf(labels: readonly string[]): ProductLabel {
  const found = labels.filter((label) => label.startsWith(PRODUCT));
  if (found.length === 0) {
    return { status: "unlabelled" };
  }
  if (found.length > 1) {
    return { status: "several", labels: found };
  }
  const [only = ""] = found;
  return { status: "one", slug: only.slice(PRODUCT.length) };
}

export function ownersFrom(
  charters: readonly Charter[],
  crossDomain: readonly CrossDomainRow[],
): Owner[] {
  return [
    ...charters.map((charter) => ({
      name: charter.domain,
      owns: charter.owns,
    })),
    ...crossDomain.map((row) => ({ name: row.slug, owns: row.owns })),
  ];
}

export function ownersOf(path: string, owners: readonly Owner[]): string[] {
  return owners
    .filter((owner) => owner.owns.some((glob) => matchesGlob(path, glob)))
    .map((owner) => owner.name);
}

function noOwnsReason(slug: string, kind: ProductRow["kind"]): string {
  const fix =
    kind === "cross-domain"
      ? "list its owned globs in the cross-domain table"
      : "write its charter's owns: list";
  return `product-${slug} has no owns: globs to check against; ${fix}, then rerun`;
}

function severalReason(numbers: readonly number[]): string {
  const named = numbers.map((number) => `#${number}`).join(", ");
  return `the body links ${numbers.length} issues (${named}); keep one Refs #<n> line that names the issue this pull request delivers, then rerun`;
}

export function auditPrPaths(input: PrPathsInput): PrPathsReport {
  const base: PrPathsReport = { pr: input.pr, checked: 0, outside: [] };
  const linked = input.linked;
  if (linked.status === "none") {
    return { ...base, reason: NO_LINK };
  }
  if (linked.status === "several") {
    return { ...base, reason: severalReason(linked.numbers) };
  }
  const number = linked.number;
  const issued: PrPathsReport = { ...base, issue: number };
  const label = productLabelOf(linked.labels);
  if (label.status === "unlabelled") {
    return {
      ...issued,
      reason: `issue #${number} carries no product label; give it exactly one product-<slug> label from the products table`,
    };
  }
  if (label.status === "several") {
    return {
      ...issued,
      reason: `issue #${number} carries ${label.labels.length} product labels (${label.labels.join(", ")}); keep exactly one`,
    };
  }
  const slug = label.slug;
  if (slug === NONE) {
    return {
      ...issued,
      reason: `issue #${number} carries product-none, which owns no paths, so no path can be checked against it; give the issue its product`,
    };
  }
  const row = input.rows.find((candidate) => candidate.slug === slug);
  if (row === undefined) {
    return {
      ...issued,
      reason: `product-${slug} names no product in the products table; use a slug from the table`,
    };
  }
  const product = input.owners.find((owner) => owner.name === slug);
  if (product === undefined || product.owns.length === 0) {
    return { ...issued, reason: noOwnsReason(slug, row.kind) };
  }
  const outside = input.changed
    .filter((path) => ownersOf(path, [product]).length === 0)
    .map((path) => ({ path, owners: ownersOf(path, input.owners) }));
  return {
    ...issued,
    product: slug,
    checked: input.changed.length,
    outside,
  };
}
