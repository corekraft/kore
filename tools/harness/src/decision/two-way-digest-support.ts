import type { DigestDefault, DigestPull } from "./two-way-digest.js";

export const SINCE = "2026-11-22";
export const OWNER = "corekraft-owner";
export const REPO = "corekraft/kore";
export const MERGED_AT = "2026-11-25T10:00:00Z";
export const HEAD = "c".repeat(40);

const ALIAS = /c(\d+): object\(oid: "([0-9a-f]+)"\)/g;

export function answerStatuses(args: readonly string[]) {
  const query = args.find((arg) => arg.startsWith("query=")) ?? "";
  const repository: Record<string, unknown> = {};
  for (const [, index, oid] of query.matchAll(ALIAS)) {
    repository[`c${index}`] = {
      oid,
      status: { contexts: [{ context: "kore/evidence", state: "SUCCESS" }] },
    };
  }
  return {
    code: 0,
    stdout: JSON.stringify({ data: { repository } }),
    stderr: "",
  };
}

export function pull(overrides: Partial<DigestPull> = {}): DigestPull {
  return {
    number: 2362,
    title: "Evidence proof",
    body: "Safety pattern: no-behaviour-change\n",
    labels: ["product-harness"],
    mergedAt: MERGED_AT,
    head: HEAD,
    reviews: [],
    comments: [],
    ...overrides,
  };
}

export function defaulted(
  overrides: Partial<DigestDefault> = {},
): DigestDefault {
  return {
    number: 2264,
    title: "Decision: which store holds the backups?",
    labels: ["product-factory"],
    defaultedAt: "2026-11-24T09:00:00Z",
    overturned: false,
    ...overrides,
  };
}

export const APPROVAL_BY_OWNER = {
  author: OWNER,
  state: "APPROVED",
  at: "2026-11-25T09:00:00Z",
};
