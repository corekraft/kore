import { ProductsError } from "./error.js";
import type { ProductRow } from "./table.js";

export const PRODUCT_LABEL_COLOR = "c5def5";

export const productLabel = (slug: string): string => `product-${slug}`;

export interface OpenIssue {
  number: number;
  labels: readonly string[];
}

export interface LabelPlanInput {
  rows: readonly ProductRow[];
  openIssues: readonly OpenIssue[];
  existingLabels: readonly string[];
  overrides: ReadonlyMap<number, string>;
}

export interface LabelCreate {
  name: string;
  color: string;
  description: string;
}

export interface IssueLabelWrite {
  number: number;
  slug: string;
  add: string[];
  remove: string[];
}

export interface LabelSkip {
  number: number;
  reason: string;
}

export interface LabelPlan {
  creates: LabelCreate[];
  writes: IssueLabelWrite[];
  skipped: LabelSkip[];
}

function desiredSlugs(
  rows: readonly ProductRow[],
  overrides: ReadonlyMap<number, string>,
): Map<number, string> {
  const known = new Set(rows.map((row) => row.slug));
  const desired = new Map<number, string>();
  for (const row of rows) {
    for (const item of row.items) {
      desired.set(item, row.slug);
    }
  }
  for (const [number, slug] of overrides) {
    if (!known.has(slug)) {
      throw new ProductsError(
        `--override ${number}=${slug} names no product in the products table; use a slug from the table.`,
      );
    }
    desired.set(number, slug);
  }
  return desired;
}

function writeFor(issue: OpenIssue, slug: string): IssueLabelWrite | undefined {
  const wanted = productLabel(slug);
  const current = issue.labels.filter((label) => label.startsWith("product-"));
  const add = current.includes(wanted) ? [] : [wanted];
  const remove = current.filter((label) => label !== wanted);
  if (add.length === 0 && remove.length === 0) {
    return undefined;
  }
  return { number: issue.number, slug, add, remove };
}

export function planProductLabels(input: LabelPlanInput): LabelPlan {
  const open = new Map(input.openIssues.map((issue) => [issue.number, issue]));
  const existing = new Set(input.existingLabels);
  const names = new Map(input.rows.map((row) => [row.slug, row.name]));
  const creates: LabelCreate[] = [];
  const writes: IssueLabelWrite[] = [];
  const skipped: LabelSkip[] = [];
  const desired = desiredSlugs(input.rows, input.overrides);
  for (const number of [...desired.keys()].sort((a, b) => a - b)) {
    const slug = desired.get(number) ?? "";
    const issue = open.get(number);
    if (issue === undefined) {
      skipped.push({ number, reason: "not an open issue" });
      continue;
    }
    if (issue.labels.includes("spec")) {
      skipped.push({
        number,
        reason: "spec: a specification carries no product label",
      });
      continue;
    }
    const write = writeFor(issue, slug);
    if (write === undefined) {
      continue;
    }
    writes.push(write);
    for (const name of write.add) {
      if (!existing.has(name) && !creates.some((c) => c.name === name)) {
        creates.push({
          name,
          color: PRODUCT_LABEL_COLOR,
          description: `Product: ${names.get(slug) ?? slug}`,
        });
      }
    }
  }
  return { creates, writes, skipped };
}
