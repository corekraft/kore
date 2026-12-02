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

export function defaultSignals() {
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(readWindowed).mockResolvedValue({ events: [], warnings: [] });
  vi.mocked(fromOverturns).mockResolvedValue({ events: [] });
  vi.mocked(decisionIssues).mockReturnValue([]);
  vi.mocked(readPollCursor).mockResolvedValue({});
  vi.mocked(writePollCursor).mockResolvedValue();
}

export const signal = (kind: string, id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind,
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

export const ciMain = (id: number, occurredAt: string): EventInput => ({
  id: `github:ci.main:${id}`,
  source: "github",
  kind: "ci.main",
  occurredAt,
  outcome: "success",
});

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
