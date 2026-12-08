import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  endOnHc,
  endReported,
  openSessionTarget,
  settleEnded,
  settleSessionTarget,
  terminalsFor,
} from "../session/index.js";
import { advisorPortsOf } from "./decision-advisor-ports.js";

const open = vi.hoisted(() => vi.fn());
vi.mock("../decision/index.js", () => ({ ADVISOR_SESSION: /^advise-/ }));
vi.mock("../sender/index.js", () => ({}));
vi.mock("../session/index.js", () => ({
  endOnHc: vi.fn(),
  endReported: vi.fn(),
  openSessionTarget: vi.fn(),
  SessionRegistry: { open },
  settleEnded: vi.fn(),
  settleSessionTarget: vi.fn(),
  terminalsFor: vi.fn(),
}));

const NOW = "2026-12-08T03:00:00.000Z";
const RECENT = "2026-12-08T02:00:00.000Z";
const OLD = "2026-12-08T00:30:00.000Z";
const NAME = "advise-12-abcdef";
const terminals = { get: vi.fn(), list: vi.fn() };
const ledger = { listOfKind: vi.fn(), record: vi.fn() };
const registry = { read: vi.fn() };

function portsWith() {
  const deps = {
    env: {},
    clock: { now: () => new Date(NOW) },
    stderr: vi.fn(),
  };
  return {
    ports: advisorPortsOf(deps as never, "/repo", "o/r", ledger as never),
  };
}

function recorded(record: Record<string, unknown>): void {
  vi.mocked(openSessionTarget).mockResolvedValue({
    target: { name: NAME, record, registry },
  } as never);
  registry.read.mockResolvedValue(record);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(terminalsFor).mockReturnValue(terminals as never);
  terminals.list.mockResolvedValue([]);
});

describe("after a reboot or a lost parent", () => {
  it.each([
    { state: "finished" },
    { error: { kind: "not-found", message: "gone" } },
  ])(
    "counts a session as failed when its terminal is gone (%j), so its brief moves on",
    async (view) => {
      recorded({ terminal: "t5", createdAt: OLD });
      vi.mocked(settleSessionTarget).mockResolvedValue({ error: "gone" });
      vi.mocked(endOnHc).mockResolvedValue("left");
      terminals.get.mockResolvedValue(view);
      expect(await portsWith().ports.state(NAME)).toMatchObject({
        kind: "ended",
        outcome: "failed",
      });
      expect(settleEnded).toHaveBeenCalled();
    },
  );

  it("closes the record of a reported session whose terminal is gone", async () => {
    const result = { outcome: "done", at: RECENT, summary: "decided" };
    recorded({ terminal: "t5", createdAt: RECENT, reportSeq: 1, result });
    vi.mocked(endReported).mockResolvedValue("not ours");
    terminals.get.mockResolvedValue({ state: "finished" });
    await portsWith().ports.state(NAME);
    expect(settleEnded).toHaveBeenCalled();
  });
});

describe("the sweep", () => {
  it("settles each open session of the schedule, and reads no other session", async () => {
    open.mockResolvedValue({
      all: async () => ({
        records: [
          { name: NAME },
          { name: "advise-13-abcdef", closedAt: OLD },
          { name: "pr12-reviewer" },
        ],
        unreadable: [],
      }),
    } as never);
    vi.mocked(openSessionTarget).mockResolvedValue({ error: "no session" });
    await portsWith().ports.sweep();
    expect(vi.mocked(openSessionTarget).mock.calls.map(([, n]) => n)).toEqual([
      NAME,
    ]);
  });
});

describe("the event of a decision that the schedule got made", () => {
  it("is recorded once for each issue", async () => {
    ledger.listOfKind.mockResolvedValue([{ number: 9 }]);
    ledger.record.mockResolvedValue({ ok: true });
    const { ports } = portsWith();
    expect(await ports.record(9)).toBeUndefined();
    expect(ledger.record).not.toHaveBeenCalled();
    expect(await ports.record(12)).toBeUndefined();
    expect(ledger.record).toHaveBeenCalledExactlyOnceWith({
      source: "claude",
      kind: "decision.scheduled",
      occurredAt: NOW,
      number: 12,
    });
  });

  it("gives the cause when the ledger refuses it", async () => {
    ledger.listOfKind.mockResolvedValue([]);
    ledger.record.mockResolvedValue({ ok: false, message: "locked" });
    expect(await portsWith().ports.record(12)).toContain("locked");
  });
});
