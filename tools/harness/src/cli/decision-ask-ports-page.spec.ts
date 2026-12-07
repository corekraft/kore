import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { askPorts } from "./decision-ask-ports.js";
import { pageStateReader } from "./decision-page-state.js";

vi.mock("./decision-page-state.js", () => ({ pageStateReader: vi.fn() }));

const TARGET = { idea: "0008", number: "878", repo: "corekraft/kore" };
const NOW = new Date("2026-12-06T10:00:00Z");

type Recorded =
  { ok: true; event: object } | { ok: false; field: string; message: string };

function readsAs(page: { state: string; cause?: string }): void {
  vi.mocked(pageStateReader).mockReturnValue(vi.fn(async () => page) as never);
}

function portsWith(recorded: Recorded = { ok: true, event: {} }) {
  const stderr = vi.fn<(text: string) => void>();
  const record = vi.fn(async () => recorded);
  const context = contextWith({
    runner: { run: vi.fn() },
    clock: { now: () => NOW },
    stderr,
  });
  const ledger = { record } as unknown as Ledger;
  return { ports: askPorts(context, "/repo", ledger), stderr, record };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the decision ask page adapter reports the page it reads", () => {
  it("warns on stderr and records a decision.page-warned event for a stale page", async () => {
    readsAs({ state: "stale" });
    const { ports, stderr, record } = portsWith();

    const page = await ports.page?.(TARGET as never);

    expect(page).toEqual({ state: "stale" });
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("#878"));
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "claude",
        kind: "decision.page-warned",
        occurredAt: NOW.toISOString(),
        number: 878,
        label: "stale decision ask",
      }),
    );
  });

  it("says nothing and records nothing for a current page", async () => {
    readsAs({ state: "current" });
    const { ports, stderr, record } = portsWith();

    await ports.page?.(TARGET as never);

    expect(stderr).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("keeps the page it read, and says on stderr that the event was not recorded, when the ledger refuses it", async () => {
    readsAs({ state: "missing" });
    const { ports, stderr } = portsWith({
      ok: false,
      field: "kind",
      message: "disk full",
    });

    const page = await ports.page?.(TARGET as never);

    expect(page).toEqual({ state: "missing" });
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("was not recorded: disk full"),
    );
  });
});
