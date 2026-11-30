// Fixtures shared by the flow constraint command's specs: a command context with its output captured, a ledger, and the constraints constraintOf returns. A support file is not a unit, so it has no spec of its own (ADR 0098).
import { vi } from "vitest";
import type {
  Constraint,
  ConstraintShares,
  FlowLimits,
  HoursPercentiles,
  PrWait,
  WaitRow,
  WipGroups,
} from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";

export const ROOT = "/repo";
export const ASOF = "2026-11-01T04:00:00Z";
export const SINCE = "2026-11-01T00:00:00Z";
export const HOUR = 3_600_000;
export const T0 = Date.parse(SINCE);
export const END = Date.parse(ASOF);

/** The flow limits every constraint carries in these specs: nothing waiting, nothing dark. */
export const LIMITS: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};

/** The work in progress per product and per shape stage every constraint carries in these specs: one product open, one implementation pull request open. */
export const WIP: WipGroups = {
  products: [
    {
      group: "product-factory",
      basis: "product",
      open: 1,
      limit: 2,
      binds: false,
    },
  ],
  stages: [
    { stage: "decision", open: 0 },
    { stage: "contract", open: 0 },
    { stage: "implementation", open: 1 },
    { stage: "live proof", open: 0 },
    { stage: "activation", open: 0 },
  ],
  unstaged: 0,
};

const NONE: HoursPercentiles = {
  count: 0,
  p50Hours: null,
  p75Hours: null,
  p90Hours: null,
};

/** The send-back share and host load every constraint carries in these specs: nothing merged and no host sample in range. */
export const SHARES: ConstraintShares = {
  sendBacksPerMergedChange: {
    trailingDays: 7,
    minMergedChanges: 5,
    current: { status: "insufficient merged changes", merged: 0, needed: 5 },
    trailingAverage: {
      status: "insufficient merged changes",
      merged: 0,
      needed: 5,
    },
  },
  hostPressure: { trailingDays: 7, samples: 0, levels: [] },
};

/** A ledger event that the command hands on to constraintOf, unread. */
export const OWNER_EVENTS = [
  {
    schema: 1,
    id: "issue.labelled:7",
    source: "github",
    kind: "issue.labelled",
    occurredAt: SINCE,
    recordedAt: SINCE,
    number: 7,
    label: "needs-info",
  },
] as LedgerEvent[];

/** The command's context with the fakes it reads, every write spied on. */
export function contextOf(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const writeFile = vi.fn();
  const appendFile = vi.fn();
  const context = contextWith(
    {
      clock: { now: () => new Date(ASOF) },
      root: vi.fn().mockResolvedValue(ROOT),
      fs: { exists: vi.fn(), readFile: vi.fn(), writeFile, appendFile },
      stdout,
      stderr,
    },
    { "as-of": ASOF, ...options },
    json,
  );
  return { context, stdout, stderr, writeFile, appendFile };
}

/** A ledger that lists these events, and the write spy it would record through. */
export function ledgerWith(events: LedgerEvent[]) {
  const fake = fakeLedger(events);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fake.ledger });
  return fake;
}

/** A wait with nothing waited in it. */
export const idle = (wait: WaitRow["wait"]): WaitRow => ({
  wait,
  resolved: [],
  open: [],
  resolvedSeconds: 0,
  openSeconds: 0,
  totalSeconds: 0,
});

/** A PR wait with no pull request in it: nothing merged or open. */
export const IDLE_PR: PrWait = {
  resolved: [],
  open: [],
  merged: { all: NONE, twoWay: NONE, notTwoWay: NONE },
  openPulls: { count: 0, twoWay: 0, notTwoWay: 0, oldest: null, byAge: [] },
};

/** constraintOf returns this constraint: the owner wait resolved for three hours, the slot wait idle. */
export function ownerConstraint(): Constraint {
  const owner: WaitRow = {
    wait: "owner-decision",
    resolved: [[T0, T0 + 3 * HOUR]],
    open: [],
    resolvedSeconds: 10800,
    openSeconds: 0,
    totalSeconds: 10800,
  };
  const slot = idle("slot");
  return {
    asOf: new Date(END),
    window: [T0, END],
    rows: [owner, slot],
    largest: owner,
    limits: LIMITS,
    wip: WIP,
    ...SHARES,
    prWait: IDLE_PR,
  };
}

/** constraintOf returns this constraint: the proof wait open in two environments, local the larger. */
export function proofConstraint(): Constraint {
  const slot = idle("slot");
  const owner = idle("owner-decision");
  const kore: WaitRow = {
    wait: "proof-activation",
    environment: "kore-vps",
    resolved: [],
    open: [[T0 + 2 * HOUR, END]],
    resolvedSeconds: 0,
    openSeconds: 2 * 3600,
    totalSeconds: 2 * 3600,
  };
  const local: WaitRow = {
    wait: "proof-activation",
    environment: "local",
    resolved: [],
    open: [[T0, END]],
    resolvedSeconds: 0,
    openSeconds: 4 * 3600,
    totalSeconds: 4 * 3600,
  };
  return {
    asOf: new Date(END),
    window: [T0, END],
    rows: [owner, slot, kore, local],
    largest: local,
    limits: LIMITS,
    wip: WIP,
    ...SHARES,
    prWait: IDLE_PR,
  };
}
