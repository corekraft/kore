// `flow hooks`: reads the hook-times file for a window and prints its calls and CPU per minute. The main root, the file's
// parser and the figures are mocks (ADR 0098); the file system is the harness's fake.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hookCpu } from "../flow/index.js";
import { parseHookTimes } from "../hook/index.js";
import {
  mainRoot,
  type CommandContext,
  type CliDeps,
} from "../runtime/index.js";
import { testHarness } from "../testing/index.js";
import { hooks } from "./flow-hooks-command.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("../hook/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hook/index.js")>()),
  parseHookTimes: vi.fn(),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  hookCpu: vi.fn(),
}));

const FILE = "/main/.kore/state/hook-times.jsonl";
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
  files: Record<string, string> = { [FILE]: "TEXT" },
) {
  const h = testHarness({ files });
  h.deps.clock = { now: () => NOW } as unknown as CliDeps["clock"];
  const context: CommandContext = { json, options, deps: h.deps };
  return { context, out: () => h.out(), err: () => h.err() };
}

function fileHolding(times: unknown[], skipped = 0) {
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(parseHookTimes).mockReturnValue({
    times: times as never,
    skipped,
  });
}

describe("flow hooks window", () => {
  beforeEach(() => {
    vi.mocked(hookCpu).mockReturnValue(FIGURES);
  });

  it("reads the hook-times file under the main checkout for the last hour, ending now, when no window is given", async () => {
    const runs = [{ hook: "guard", cpuMs: 1 }];
    fileHolding(runs);
    const { context } = contextOf();
    expect(await hooks.run(context)).toBe(0);
    expect(parseHookTimes).toHaveBeenCalledWith("TEXT", {
      since: new Date("2026-11-29T10:00:00.000Z"),
      until: new Date("2026-11-29T11:00:00.000Z"),
    });
    expect(hookCpu).toHaveBeenCalledWith(runs, 60);
  });

  it("reads the window it is given, and divides by its minutes", async () => {
    fileHolding([]);
    const { context } = contextOf({
      since: "2026-11-29T10:50:00Z",
      until: "2026-11-29T11:00:00Z",
    });
    await hooks.run(context);
    expect(parseHookTimes).toHaveBeenCalledWith("TEXT", {
      since: new Date("2026-11-29T10:50:00.000Z"),
      until: new Date("2026-11-29T11:00:00.000Z"),
    });
    expect(hookCpu).toHaveBeenCalledWith([], 10);
  });

  it("refuses a window that ends before it starts, with exit 2, and reads nothing", async () => {
    fileHolding([]);
    const { context, err } = contextOf({
      since: "2026-11-29T11:00:00Z",
      until: "2026-11-29T10:00:00Z",
    });
    expect(await hooks.run(context)).toBe(2);
    expect(err()).toContain("--since");
    expect(mainRoot).not.toHaveBeenCalled();
    expect(parseHookTimes).not.toHaveBeenCalled();
  });

  it("refuses a window that has no length, with exit 2", async () => {
    fileHolding([]);
    const { context } = contextOf({
      since: "2026-11-29T11:00:00Z",
      until: "2026-11-29T11:00:00Z",
    });
    expect(await hooks.run(context)).toBe(2);
  });

  it("refuses an unreadable time, naming the flag, with exit 2", async () => {
    fileHolding([]);
    const { context, err } = contextOf({ since: "yesterday" });
    expect(await hooks.run(context)).toBe(2);
    expect(err()).toContain("--since");
  });
});

describe("flow hooks file", () => {
  beforeEach(() => {
    vi.mocked(hookCpu).mockReturnValue(FIGURES);
  });

  it("reads the file --file names, relative to the working directory, and resolves no main root", async () => {
    fileHolding([]);
    const { context } = contextOf({ file: "times.jsonl" }, false, {
      "/work/tree/times.jsonl": "GIVEN",
    });
    expect(await hooks.run(context)).toBe(0);
    expect(parseHookTimes).toHaveBeenCalledWith("GIVEN", expect.anything());
    expect(mainRoot).not.toHaveBeenCalled();
  });

  it("reads an absent file as no hook runs, and says hook timings are written only while hook-server is on", async () => {
    fileHolding([]);
    const { context, out } = contextOf({}, false, {});
    expect(await hooks.run(context)).toBe(0);
    expect(parseHookTimes).toHaveBeenCalledWith("", expect.anything());
    expect(out()).toContain(
      `No hook-times file at ${FILE}: hook runs are timed only while hook-server is on in the local overlay.`,
    );
  });

  it("reads nothing and exits 1, naming the fix, when no main checkout root can be found", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);
    const { context, err } = contextOf();
    expect(await hooks.run(context)).toBe(1);
    expect(err()).toContain("--file <path>");
    expect(parseHookTimes).not.toHaveBeenCalled();
  });
});

describe("flow hooks output", () => {
  beforeEach(() => {
    vi.mocked(hookCpu).mockReturnValue(FIGURES);
  });

  it("prints the window's totals, its share of one CPU, and each hook", async () => {
    fileHolding([]);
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
    expect(text).not.toContain("No hook-times file");
  });

  it("says no hook ran when the window holds none", async () => {
    vi.mocked(hookCpu).mockReturnValue({
      ...FIGURES,
      calls: 0,
      byHook: [],
    });
    fileHolding([]);
    const { context, out } = contextOf();
    await hooks.run(context);
    expect(out()).toContain("By hook: no hook ran in the window");
  });

  it("counts the malformed lines it skipped", async () => {
    fileHolding([], 4);
    const { context, out } = contextOf();
    await hooks.run(context);
    expect(out()).toContain("skipped 4 malformed line(s)");
  });

  it("prints the figures as one JSON object with the window, the file it read and the skipped count", async () => {
    fileHolding([], 2);
    const { context, out } = contextOf({}, true);
    await hooks.run(context);
    expect(JSON.parse(out())).toEqual({
      ...FIGURES,
      since: "2026-11-29T10:00:00.000Z",
      until: "2026-11-29T11:00:00.000Z",
      file: FILE,
      fileFound: true,
      skippedLines: 2,
    });
  });
});
