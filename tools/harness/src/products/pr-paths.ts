// The pure core of the pull-request-outside-product audit (ADR 0193, #2286). Given a pull request's changed
// paths, the labels of the issue its body links, the products table and each owner's globs, it reports the
// changed paths outside the product's owns, each with the owners that claim it. It reads no file and makes
// no gh call, and it never fails a pull request: the audit reports, as audit before enforce asks.

import { matchesGlob } from "node:path";
import type { Charter } from "../kb/index.js";
import type { CrossDomainRow } from "./cross-domain.js";
import type { ProductRow } from "./table.js";

const PRODUCT = "product-";
const NONE = "none";
/** A trailer line a body carries: Refs, Closes or Fixes and an issue, at the start of its line, nothing else on it. */
const TRAILER = /^(?:Refs|Closes|Fixes) #(\d+)[ \t\r]*$/gm;
const NO_LINK =
  "the body links no issue: add a Refs #<n> line that names the issue, then rerun";

/** A party that owns paths: a domain or dormant domain (its slug), a cross-domain product (its slug), or the platform. */
export interface Owner {
  name: string;
  owns: readonly string[];
}

/** One changed path outside the product's owns, with the owners that claim it; empty when no owner does. */
export interface OutsidePath {
  path: string;
  owners: string[];
}

/** An issue's product labels: none, several (a refusal the products check names), or the one slug it carries. */
export type ProductLabel =
  | { status: "unlabelled" }
  | { status: "several"; labels: string[] }
  | { status: "one"; slug: string };

/**
 * The issues a pull request body links: none, several distinct ones (a refusal the audit names), or the one
 * issue with its labels. The audit checks a path against the product of that one issue only.
 */
export type LinkedIssue =
  | { status: "none" }
  | { status: "several"; numbers: number[] }
  | { status: "one"; number: number; labels: readonly string[] };

export interface PrPathsInput {
  pr: number;
  /** The issues the body links, as linkedIssuesOf reads them and the labels of the one it names. */
  linked: LinkedIssue;
  changed: readonly string[];
  rows: readonly ProductRow[];
  owners: readonly Owner[];
}

/** The audit's report for one pull request: the paths outside the product, or why no path was checked. */
export interface PrPathsReport {
  pr: number;
  issue?: number | undefined;
  product?: string | undefined;
  /** Why no path was checked, with its fix; undefined when the paths were checked. */
  reason?: string | undefined;
  checked: number;
  outside: OutsidePath[];
}

/**
 * The distinct issues a body links with a Refs, Closes or Fixes line at the start of a line, in the order the
 * body first names them. A trailer quoted inside the text, or indented, names no issue.
 */
export function linkedIssuesOf(body: string): number[] {
  const numbers = [...body.matchAll(TRAILER)].map((match) => Number(match[1]));
  return [...new Set(numbers)];
}

/** The product labels among an issue's labels: unlabelled, several, or the one slug it carries. */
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

/** Every charter's domain and every cross-domain product, as the owners the audit matches paths against. */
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

/** The names of the owners whose globs match a path, in the order the owners are given. */
export function ownersOf(path: string, owners: readonly Owner[]): string[] {
  return owners
    .filter((owner) => owner.owns.some((glob) => matchesGlob(path, glob)))
    .map((owner) => owner.name);
}

/** The reason a product's paths cannot be checked, with its fix: a missing row or owns list, or product-none. */
function noOwnsReason(slug: string, kind: ProductRow["kind"]): string {
  const fix =
    kind === "cross-domain"
      ? "list its owned globs in the cross-domain table"
      : "write its charter's owns: list";
  return `product-${slug} has no owns: globs to check against; ${fix}, then rerun`;
}

/** The reason a body that links several issues is not audited: one issue is checked, so the body keeps one. */
function severalReason(numbers: readonly number[]): string {
  const named = numbers.map((number) => `#${number}`).join(", ");
  return `the body links ${numbers.length} issues (${named}); keep one Refs #<n> line that names the issue this pull request delivers, then rerun`;
}

/**
 * Audits one pull request. Nothing is checked, and a reason says why, when the body links no issue or several,
 * the issue carries no product label or several, the label is product-none, or the product has no owns globs
 * (a missing owns list or an empty one). Otherwise each changed path outside the product's owns is reported
 * with the owners that claim it.
 */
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
