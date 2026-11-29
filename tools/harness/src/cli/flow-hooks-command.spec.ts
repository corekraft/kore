// `flow hooks`: reads the hook.time events of a window and prints their calls and CPU per minute. The ledger, and the figures, are mocks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hookCpu } from "../flow/index.js";
import type { CommandContext, CliDeps } from "../runtime/index.js";
import { testHarness } from "../testing/index.js";
import { openLedger } from "./ledger-commands.js";
import { hooks } from "./flow-hooks-command.js";

vi.mock("./ledger-commands.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ledger-commands.js")>()),
  openLedger: vi.fn(),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  hookCpu: vi.fn(),
}));

const NOW = new Date("2026-11-29T11:00:00.000Z");

const FIGURES = {
  minutes: 60,
  calls: 120,
  sessions: 3,
  cpuSeconds: 1200,
  perMinute: { calls: 2, cpuSeconds: 20 },
  cpuShare: 0.33,
  byHook: [
    { hook: "guard", calls: 60, cpuSeconds: 900 },
    { hook: "feedback:post-edit", calls: 60, cpuSeconds: 300 },
  ],
};

function contextOf(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const h = testHarness();
  h.deps.clock = { now: () => NOW } as unknown as CliDeps["clock"];
  const context: CommandContext = { json, options, deps: h.deps };
  return { context, out: () => h.out(), err: () => h.err() };
}

function ledgerReturning(events: unknown[], skipped = 0) {
  const list = vi.fn().mockResolvedValue({ events, skipped });
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list } as never,
  });
  return list;
}

describe("flow hooks window", () => {
  beforeEach(() => {
    vi.mocked(hookCpu).mockReturnValue(FIGURES);
  });

  it("reads the last hour, ending now, when no window is given", async () => {
    const list = ledgerReturning([]);
    const { context } = contextOf();
    expect(await hooks.run(context)).toBe(0);
    expect(list).toHaveBeenCalledWith({
      kind: "hook.time",
      since: "2026-11-29T10:00:00.000Z",
      until: "2026-11-29T11:00:00.000Z",
    });
    expect(hookCpu).toHaveBeenCalledWith([], 60);
  });

  it("reads the window it is given, and divides by its minutes", async () => {
    const list = ledgerReturning([]);
    const { context } = contextOf({
      since: "2026-11-29T10:50:00Z",
      until: "2026-11-29T11:00:00Z",
    });
    await hooks.run(context);
    expect(list).toHaveBeenCalledWith({
      kind: "hook.time",
      since: "2026-11-29T10:50:00.000Z",
      until: "2026-11-29T11:00:00.000Z",
    });
    expect(hookCpu).toHaveBeenCalledWith([], 10);
  });

  it("refuses a window that ends before it starts, with exit 2", async () => {
    ledgerReturning([]);
    const { context, err } = contextOf({
      since: "2026-11-29T11:00:00Z",
      until: "2026-11-29T10:00:00Z",
    });
    expect(await hooks.run(context)).toBe(2);
    expect(err()).toContain("--since");
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("refuses a window that has no length, with exit 2", async () => {
    ledgerReturning([]);
    const { context } = contextOf({
      since: "2026-11-29T11:00:00Z",
      until: "2026-11-29T11:00:00Z",
    });
    expect(await hooks.run(context)).toBe(2);
  });

  it("refuses an unreadable time, naming the flag, with exit 2", async () => {
    ledgerReturning([]);
    const { context, err } = contextOf({ since: "yesterday" });
    expect(await hooks.run(context)).toBe(2);
    expect(err()).toContain("--since");
  });

  it("reads no ledger and exits 1 when the shared ledger cannot be found", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger root" });
    const { context, err } = contextOf();
    expect(await hooks.run(context)).toBe(1);
    expect(err()).toBe("no ledger root\n");
  });
});

describe("flow hooks output", () => {
  beforeEach(() => {
    vi.mocked(hookCpu).mockReturnValue(FIGURES);
  });

  it("prints the window's totals, its share of one CPU, and each hook", async () => {
    ledgerReturning([]);
    const { context, out } = contextOf();
    await hooks.run(context);
    const text = out();
    expect(text).toContain(
      "Hook CPU from 2026-11-29T10:00:00.000Z to 2026-11-29T11:00:00.000Z (60 minutes)",
    );
    expect(text).toContain("Hook runs: 120, 2 per minute, from 3 sessions");
    expect(text).toContain(
      "CPU: 1200 s, 20 CPU-seconds per minute, 0.33 of one CPU",
    );
    expect(text).toContain("  guard: 60 runs, 900 CPU-s");
    expect(text).toContain("  feedback:post-edit: 60 runs, 300 CPU-s");
  });

  it("says no hook ran when the window holds none", async () => {
    vi.mocked(hookCpu).mockReturnValue({
      ...FIGURES,
      calls: 0,
      byHook: [],
    });
    ledgerReturning([]);
    const { context, out } = contextOf();
    await hooks.run(context);
    expect(out()).toContain("By hook: no hook ran in the window");
  });

  it("counts the malformed ledger lines it skipped", async () => {
    ledgerReturning([], 4);
    const { context, out } = contextOf();
    await hooks.run(context);
    expect(out()).toContain("skipped 4 malformed ledger line(s)");
  });

  it("prints the figures as one JSON object with the window and the skipped count", async () => {
    ledgerReturning([], 2);
    const { context, out } = contextOf({}, true);
    await hooks.run(context);
    expect(JSON.parse(out())).toEqual({
      ...FIGURES,
      since: "2026-11-29T10:00:00.000Z",
      until: "2026-11-29T11:00:00.000Z",
      skippedLines: 2,
    });
  });
});
