// Fixtures shared by the two specs of `decision two-way-digest` (#2261). Test support only: no command
// reads it, and each spec mocks its own modules, since vi.mock applies to the file that calls it.
import { vi } from "vitest";
import type { TwoWayDigest } from "../decision/index.js";
import type { Ledger, LedgerEvent } from "../ledger/index.js";
import { contextWith } from "./command-support.js";

export const OWNER = "corekraft-owner";
export const REPO = "corekraft/kore";
export const SINCE = "2026-11-22";

/** What the mocked digest renderer returns: an empty window, so the output tests read a fixed text. */
export const DIGEST: TwoWayDigest = {
  text: "Two-way digest since 2026-11-22: total 0; defaulted 0; unasked merged 0; overturned or reverted 0\nNothing defaulted or merged unasked in this window.",
  folded: "<details>",
  model: {
    since: SINCE,
    total: 0,
    defaulted: 0,
    unaskedMerged: 0,
    marked: 0,
    byProduct: [],
    byPattern: [],
    items: [],
    shown: 0,
    command: `node skills/bin/harness.mjs decision two-way-digest --since ${SINCE}`,
  },
};

/** A ledger that lists the given events by kind, and records nothing. */
export function ledgerWith(events: Partial<LedgerEvent>[]) {
  const list = vi.fn((filter: { kind?: string }) =>
    Promise.resolve({
      events: events.filter((e) => e.kind === filter.kind) as LedgerEvent[],
      skipped: 0,
    }),
  );
  const record = vi.fn();
  return { ledger: { list, record } as unknown as Ledger, list, record };
}

/** A decision.defaulted event for one issue; an audit-mode would-default is one that did not close it. */
export const defaultEvent = (
  number: number,
  occurredAt: string,
  wouldDefault = false,
): Partial<LedgerEvent> => ({
  kind: "decision.defaulted",
  number,
  occurredAt,
  wouldDefault,
});

/** A merged pull request as gh pr list prints it, with the fields the command reads. */
export function ghPull(
  number: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    number,
    title: `Change ${number}`,
    body: "Safety pattern: no-behaviour-change\n",
    labels: [{ name: "product-harness" }],
    mergedAt: "2026-11-25T10:00:00Z",
    mergeCommit: { oid: String(number).padStart(40, "a") },
    reviews: [],
    comments: [],
    ...overrides,
  };
}

/** A command context whose stdout and stderr are fakes; the options are the flags as the parser gives them. */
export function context(
  options: Record<string, string | boolean> = { since: SINCE },
  json = false,
) {
  const deps = {
    root: vi.fn(() => Promise.resolve("/repo")),
    runner: { run: vi.fn() },
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
  };
  return { ctx: contextWith(deps, options, json), deps };
}
