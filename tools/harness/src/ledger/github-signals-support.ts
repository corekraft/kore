// Fakes and data for the github-signals unit specs: the mocks' defaults, a
// recorded signal, and what the windowed listings return. Only those specs use
// them, so they stay beside them (ADR 0098). No unit is imported here.
import { vi } from "vitest";
import { decisionIssues, fromOverturns } from "./github-overturns.js";
import { readWindowed } from "./github-windowed.js";
import { acquire } from "./poll-lock.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import { heldLock } from "./github-poll-support.js";
import type { EventInput, LedgerEvent } from "./schema.js";

export const REPO = "corekraft/kore";
export const OWNER = "junners";
export const T = "2026-02-10T12:00:00Z";

/** Nothing windowed or decided, the lock free, and no cursor: the defaults each spec starts from. */
export function defaultSignals() {
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(readWindowed).mockResolvedValue({ events: [], warnings: [] });
  vi.mocked(fromOverturns).mockResolvedValue({ events: [] });
  vi.mocked(decisionIssues).mockReturnValue([]);
  vi.mocked(readPollCursor).mockResolvedValue({});
  vi.mocked(writePollCursor).mockResolvedValue();
}

/** A recorded GitHub event of `kind`, as the ledger would hold it. */
export const signal = (kind: string, id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind,
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

/** A passing check run on main, as the windowed listings return it. */
export const ciMain = (id: number, occurredAt: string): EventInput => ({
  id: `github:ci.main:${id}`,
  source: "github",
  kind: "ci.main",
  occurredAt,
  outcome: "success",
});

/** The owner's comment 5, and their review 6 a day later, as fromActions returns them. */
export const OWNER_ACTIONS: EventInput[] = [
  {
    id: "github:owner.action:comment:5",
    source: "github",
    kind: "owner.action",
    occurredAt: T,
    number: 7,
  },
  {
    id: "github:owner.action:review:6",
    source: "github",
    kind: "owner.action",
    occurredAt: "2026-02-11T00:00:00Z",
    number: 7,
  },
];
