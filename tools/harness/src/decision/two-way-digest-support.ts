// Fixtures shared by the two specs of the two-way digest gatherer (plan 18, #2261, #2473). Test support
// only: no command or gatherer reads it, and each spec mocks its own modules, since vi.mock applies to
// the file that calls it.
import type { DigestDefault, DigestPull } from "./two-way-digest.js";

export const SINCE = "2026-11-22";
export const OWNER = "corekraft-owner";
export const REPO = "corekraft/kore";
export const MERGED_AT = "2026-11-25T10:00:00Z";
/** The head commit a merged pull request fixture merged with. */
export const HEAD = "c".repeat(40);

/** A merged pull request that declares no approval: the default fixture each test changes. */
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

/** A defaulted decision that no later owner action overturned. */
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
