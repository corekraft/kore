import { describe, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";

const OCCURRED = "2026-11-30T12:00:00.000Z";
const READ = { stdout: "[]", stderr: "", code: 0 };
const NOTHING = { stdout: "", stderr: "", code: 0 };

function fakeLedger(events: unknown[] = []) {
  return {
    listOfKind: vi.fn(async () => [...events]),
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
    expect(ledger.listOfKind).toHaveBeenCalledWith("decision.defaulted");
  });
});

describe("the ledger port reads the defaulted events once per run", () => {
  it("reads the defaulted events once for every decision a run asks about", async () => {
    const ledger = fakeLedger([
      { kind: "decision.defaulted", number: 7, wouldDefault: true },
    ]);
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.recorded(7, true)).toBe(true);
    expect(await port.recorded(8, true)).toBe(false);
    expect(await port.recorded(9, false)).toBe(false);

    expect(ledger.listOfKind).toHaveBeenCalledTimes(1);
  });

  it("sees a default it recorded itself, so a decision is not defaulted twice in one run", async () => {
    const ledger = fakeLedger();
    ledger.record.mockResolvedValue({
      ok: true,
      event: { kind: "decision.defaulted", number: 7, wouldDefault: false },
    });
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.recorded(7, false)).toBe(false);
    await port.record({
      number: 7,
      wouldDefault: false,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(await port.recorded(7, false)).toBe(true);
    expect(ledger.listOfKind).toHaveBeenCalledTimes(1);
  });

  it("reads the defaulted events before it writes one, so a default is never counted twice", async () => {
    const ledger = fakeLedger();
    const steps: string[] = [];
    ledger.listOfKind.mockImplementation(async () => {
      steps.push("read");
      return [];
    });
    ledger.record.mockImplementation(async () => {
      steps.push("write");
      return {
        ok: true,
        event: { kind: "decision.defaulted", number: 7, wouldDefault: false },
      };
    });
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    await port.record({
      number: 7,
      wouldDefault: false,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(await port.recorded(7, false)).toBe(true);
    expect(steps).toEqual(["read", "write"]);
    expect(ledger.listOfKind).toHaveBeenCalledTimes(1);
  });

  it("a dry run records nothing, so a later check still finds no default", async () => {
    const ledger = fakeLedger();
    const port = ledgerPortOf(ledger as unknown as Ledger, true);

    await port.record({
      number: 7,
      wouldDefault: true,
      occurredAt: OCCURRED,
      label: "product-scope",
    });

    expect(await port.recorded(7, true)).toBe(false);
  });
});

describe("the ledger port records decision.defaulted", () => {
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

describe("the ledger port records a money hold as an owner route", () => {
  const HOLD = { number: 7, occurredAt: OCCURRED, label: "product-scope" };
  const ROUTED = {
    kind: "decision.routed",
    number: 7,
    route: "owner",
    signal: "money-screen",
  };

  it("records decision.routed to the owner with the money-screen signal, and then finds it held", async () => {
    const ledger = fakeLedger();
    ledger.record.mockResolvedValue({ ok: true, event: ROUTED });
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.held(7)).toBe(false);
    expect(await port.hold(HOLD)).toEqual({ ok: true });

    expect(ledger.record).toHaveBeenCalledWith({
      ...ROUTED,
      source: "claude",
      occurredAt: OCCURRED,
      label: "product-scope",
    });
    expect(await port.held(7)).toBe(true);
    expect(await port.held(8)).toBe(false);
    expect(ledger.listOfKind).toHaveBeenCalledTimes(1);
  });

  it("does not count a question routed to the owner by another signal as a money hold", async () => {
    const ledger = fakeLedger([{ ...ROUTED, signal: "matched" }]);
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.held(7)).toBe(false);
  });

  it("records no hold on a dry run", async () => {
    const ledger = fakeLedger();
    const port = ledgerPortOf(ledger as unknown as Ledger, true);

    expect(await port.hold(HOLD)).toEqual({ ok: true });
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("returns the ledger's refusal with its message", async () => {
    const ledger = fakeLedger();
    ledger.record.mockResolvedValue({ ok: false, message: "ledger is locked" });
    const port = ledgerPortOf(ledger as unknown as Ledger, false);

    expect(await port.hold(HOLD)).toEqual({
      ok: false,
      message: "ledger is locked",
    });
  });
});
