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
export const NOW = new Date("2026-11-30T12:00:00Z");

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

export const defaultEvent = (
  number: number,
  occurredAt: string,
  wouldDefault = false,
): LedgerEvent =>
  ledgerEvent({ kind: "decision.defaulted", number, occurredAt, wouldDefault });

function unreachedFileSystem(): FileSystem {
  const refuse = () =>
    Promise.reject(
      new Error(
        "the digest reads the ledger through listOfKind, never the file",
      ),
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

export function ledgerWith(events: LedgerEvent[]) {
  const clock: Clock = {
    now: () => new Date(0),
    sleep: () => Promise.resolve(),
  };
  const ids: IdSource = { next: () => "id-1" };
  const ledger = new Ledger(unreachedFileSystem(), clock, ids, "ledger.jsonl");
  const listOfKind = vi
    .spyOn(ledger, "listOfKind")
    .mockImplementation((kind) =>
      Promise.resolve(events.filter((event) => event.kind === kind)),
    );
  const record = vi
    .spyOn(ledger, "record")
    .mockRejectedValue(new Error("the digest writes nothing to the ledger"));
  return { ledger, listOfKind, record };
}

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
