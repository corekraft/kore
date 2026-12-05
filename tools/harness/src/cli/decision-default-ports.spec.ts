import { describe, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";

const OCCURRED = "2026-11-30T12:00:00.000Z";
const READ = { stdout: "[]", stderr: "", code: 0 };
const NOTHING = { stdout: "", stderr: "", code: 0 };

function fakeLedger(events: unknown[] = []) {
  return {
    list: vi.fn().mockResolvedValue({ events, skipped: 0 }),
    record: vi.fn(),
  };
}

function fakeRunner() {
  return { run: vi.fn().mockResolvedValue(READ) };
}

describe("the ledger port reads and writes decision.defaulted for one issue", () => {
  it("reports a default recorded only for the same issue and the same wouldDefault flag", async () => {
    const ledger = fakeLedger([
      { kind: "decision.defaulted", number: 7, wouldDefault: true },
    ]);
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.recorded(7, true)).toBe(true);
    expect(await port.recorded(7, false)).toBe(false);
    expect(await port.recorded(8, true)).toBe(false);
    expect(ledger.list).toHaveBeenCalledWith({ kind: "decision.defaulted" });
  });

  it.each([
    ["a default taken", false],
    ["an audit of a default", true],
  ])(
    "records decision.defaulted with source claude and the brief's category as its label, for %s",
    async (_label, wouldDefault) => {
      const ledger = fakeLedger();
      ledger.record.mockResolvedValue({ ok: true, event: {} });
      const port = ledgerPortOf(ledger as unknown as Ledger, false);

      const written = await port.record({
        number: 7,
        wouldDefault,
        occurredAt: OCCURRED,
        label: "product-scope",
      });

      expect(ledger.record).toHaveBeenCalledWith({
        kind: "decision.defaulted",
        source: "claude",
        number: 7,
        wouldDefault,
        occurredAt: OCCURRED,
        label: "product-scope",
      });
      expect(written).toEqual({ ok: true });
    },
  );

  it("returns the ledger's refusal with its message, so the run names what to fix", async () => {
    const ledger = fakeLedger();
    ledger.record.mockResolvedValue({
      ok: false,
      field: "number",
      message: "number must be a positive integer",
    });
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    const written = await port.record({
      number: 0,
      wouldDefault: false,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(written).toEqual({
      ok: false,
      message: "number must be a positive integer",
    });
  });

  it("a dry run appends nothing, and reports the event as written", async () => {
    const ledger = fakeLedger();
    const port = ledgerPortOf(ledger as unknown as Ledger, true);

    const written = await port.record({
      number: 7,
      wouldDefault: true,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(ledger.record).not.toHaveBeenCalled();
    expect(written).toEqual({ ok: true });
  });
});

describe("the dry-run runner answers every write without running it", () => {
  it("passes a gh read through to the runner and returns what it printed", async () => {
    const runner = fakeRunner();
    const args = ["issue", "view", "7", "--repo", "corekraft/kore"];

    const result = await dryRunnerOf(runner as unknown as Runner).run(
      "gh",
      [...args, "--json", "createdAt,comments"],
      { cwd: "/repo" },
    );

    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      [...args, "--json", "createdAt,comments"],
      { cwd: "/repo" },
    );
    expect(result).toEqual(READ);
  });

  it.each([
    ["comment", ["issue", "comment", "7", "--repo", "corekraft/kore"]],
    ["close", ["issue", "close", "7", "--repo", "corekraft/kore"]],
    ["edit", ["issue", "edit", "7", "--add-label", "decision:one-way-wait"]],
  ])(
    "answers a gh issue %s as done, and never runs it",
    async (_verb, args) => {
      const runner = fakeRunner();

      const result = await dryRunnerOf(runner as unknown as Runner).run(
        "gh",
        args,
        { cwd: "/repo" },
      );

      expect(runner.run).not.toHaveBeenCalled();
      expect(result).toEqual(NOTHING);
    },
  );
});
