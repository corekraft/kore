import { beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger } from "../ledger/index.js";
import { mainRoot } from "../runtime/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { selfUpdateCommand } from "./orchestrate-self-update.js";
import { describeUpdateFailure, selfUpdater } from "./orchestrate-tick-loop.js";

vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./orchestrate-tick-loop.js", () => ({
  describeUpdateFailure: vi.fn(),
  selfUpdater: vi.fn(),
}));

function setup(options: Record<string, string | boolean> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    root: () => Promise.resolve("/repo"),
    clock: { now: vi.fn(), sleep: vi.fn() },
    fs: {},
    ids: { next: vi.fn() },
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  const context = { json: false, options, deps } as CommandContext;
  return { context, deps, out, err };
}

function stubUpdater(run: () => Promise<void> = () => Promise.resolve()) {
  const update = vi.fn(run);
  vi.mocked(selfUpdater).mockReturnValue({ run: update } as never);
  return update;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(Ledger).mockImplementation(function () {
    return { path: "/main/.kore/state/ledger.jsonl" } as never;
  });
});

describe("orchestrate self-update: one pass", () => {
  it("runs one update pass for this checkout, recording failures in the main checkout's ledger", async () => {
    const update = stubUpdater();
    const { context, deps } = setup();

    expect(await selfUpdateCommand.run(context)).toBe(0);
    expect(Ledger).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      deps.ids,
      "/main/.kore/state/ledger.jsonl",
    );
    expect(selfUpdater).toHaveBeenCalledWith(
      deps,
      "/repo",
      vi.mocked(Ledger).mock.results[0]!.value,
    );
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("needs neither the tick nor a flag, so it reads no file before it updates", async () => {
    stubUpdater();
    const { context } = setup();

    await selfUpdateCommand.run(context);
    expect(Object.keys(context.deps.fs)).toEqual([]);
  });

  it("prints a failure the update step can explain, and exits 1", async () => {
    const failure = new Error("spawn mise ENOENT");
    stubUpdater(() => Promise.reject(failure));
    vi.mocked(describeUpdateFailure).mockReturnValue("install mise\n");
    const { context, err } = setup();

    expect(await selfUpdateCommand.run(context)).toBe(1);
    expect(describeUpdateFailure).toHaveBeenCalledWith(failure);
    expect(err.join("")).toBe("install mise\n");
  });

  it("lets an error the update step cannot explain reach the caller", async () => {
    const odd = new RangeError("odd");
    stubUpdater(() => Promise.reject(odd));
    vi.mocked(describeUpdateFailure).mockImplementation(() => {
      throw odd;
    });

    await expect(selfUpdateCommand.run(setup().context)).rejects.toBe(odd);
  });
});

describe("orchestrate self-update help", () => {
  it("names no flag, since the pass needs neither the tick nor its flags", () => {
    expect(selfUpdateCommand.options).toBeUndefined();
    expect(selfUpdateCommand.help.flags).toEqual({});
  });
});
