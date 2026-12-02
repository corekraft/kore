// Fixtures shared by the two specs of `decision two-way-digest` (#2261). Test support only: no command
// reads it, and each spec mocks its own modules, since vi.mock applies to the file that calls it.
import { vi } from "vitest";
import type { TwoWayDigest } from "../decision/index.js";
import { Ledger, type LedgerEvent } from "../ledger/index.js";
import type { LadderFall, LadderReport } from "../flow/index.js";
import type {
  Clock,
  CommandContext,
  FileSystem,
  IdSource,
} from "../runtime/index.js";
import type { LadderRead } from "./flow-ladder-facts.js";
import { contextWith } from "./command-support.js";

export const OWNER = "corekraft-owner";
export const REPO = "corekraft/kore";
export const SINCE = "2026-11-22";
/** The clock the digest reads as now: the falls are read as of this time. */
export const NOW = new Date("2026-11-30T12:00:00Z");

/** What the mocked digest renderer returns: an empty window, so the output tests read a fixed text. */
export const DIGEST: TwoWayDigest = {
  text: "Two-way digest since 2026-11-22: total 0; defaulted 0; unasked merged 0; overturned or reverted 0\nNothing defaulted or merged unasked in this window.",
  folded: "<details>",
  shorter: [],
  model: {
    since: SINCE,
    total: 0,
    defaulted: 0,
    unaskedMerged: 0,
    marked: 0,
    byProduct: [],
    byPattern: [],
    falls: [],
    items: [],
    shown: 0,
    command: `node skills/bin/harness.mjs decision two-way-digest --since ${SINCE}`,
  },
};

/** A ladder read with nothing in it: what the mocked readLadder returns when a test does not set one. */
export const EMPTY_LADDER_READ: LadderRead = {
  capabilities: [],
  problems: [],
  items: new Map(),
  reverts: [],
  reopens: [],
  closes: new Map(),
  adrs: new Map(),
  proofs: new Map(),
  activations: new Map(),
  skipped: 0,
};

/** A ladder report with the given falls and nothing else in it: what the mocked ladderReport returns. */
export function ladderReportWith(falls: LadderFall[]): LadderReport {
  return {
    capabilities: [],
    climbs: { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] },
    problems: [],
    firstLive: {
      product: "ship-an-app",
      from: "2026-11-29T00:17:34.000Z",
      live: false,
      days: 1,
      capability: null,
      liveAt: null,
    },
    falls,
  };
}

/**
 * A stored ledger event with the fields the digest reads. The rest are fixed, so each fixture is a whole
 * LedgerEvent and no spec casts one.
 */
export function ledgerEvent(
  fields: Pick<LedgerEvent, "kind" | "occurredAt"> & Partial<LedgerEvent>,
): LedgerEvent {
  return {
    schema: 1,
    id: "event-1",
    recordedAt: fields.occurredAt,
    source: "claude",
    ...fields,
  };
}

/** A decision.defaulted event for one issue; an audit-mode would-default is one that did not close it. */
export const defaultEvent = (
  number: number,
  occurredAt: string,
  wouldDefault = false,
): LedgerEvent =>
  ledgerEvent({ kind: "decision.defaulted", number, occurredAt, wouldDefault });

/** A file system no digest spec reaches: its ledger's list and record are spied, so no file is read. */
function unreachedFileSystem(): FileSystem {
  const refuse = () =>
    Promise.reject(
      new Error("the digest reads the ledger through its list, never the file"),
    );
  return {
    readLines: vi.fn<FileSystem["readLines"]>(),
    readFile: refuse,
    writeFile: refuse,
    createFile: refuse,
    appendFile: refuse,
    exists: refuse,
    readdir: refuse,
    remove: refuse,
    readlink: refuse,
    mtimeMs: refuse,
    isDirectory: refuse,
    readHead: refuse,
    readFrom: refuse,
    hasGlobMatch: refuse,
  };
}

/**
 * A ledger that lists the given events by kind. It is the real class with its list spied, so no cast is
 * needed; its record is spied to refuse, so a spec that writes fails rather than reaching the file.
 */
export function ledgerWith(events: LedgerEvent[]) {
  const clock: Clock = {
    now: () => new Date(0),
    sleep: () => Promise.resolve(),
  };
  const ids: IdSource = { next: () => "id-1" };
  const ledger = new Ledger(unreachedFileSystem(), clock, ids, "ledger.jsonl");
  const list = vi.spyOn(ledger, "list").mockImplementation((filter) =>
    Promise.resolve({
      events: events.filter((event) => event.kind === filter.kind),
      skipped: 0,
    }),
  );
  const record = vi
    .spyOn(ledger, "record")
    .mockRejectedValue(new Error("the digest writes nothing to the ledger"));
  return { ledger, list, record };
}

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
    headRefOid: String(number).padStart(40, "c"),
    reviews: [],
    comments: [],
    ...overrides,
  };
}

/** A command context whose stdout and stderr are fakes; the options are the flags as the parser gives them. */
export function context(
  options: Record<string, string | boolean> = { since: SINCE },
  json = false,
): { ctx: CommandContext; deps: ReturnType<typeof fakeDeps> } {
  const deps = fakeDeps();
  return { ctx: contextWith(deps, options, json), deps };
}

function fakeDeps() {
  return {
    root: vi.fn(() => Promise.resolve("/repo")),
    clock: { now: () => NOW, sleep: () => Promise.resolve() },
    runner: { run: vi.fn() },
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
  };
}
