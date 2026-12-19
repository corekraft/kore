import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError, readOverlay } from "../flag/index.js";
import { copyStageLedger } from "../ledger/index.js";
import { CommandError, mainRoot, type CliDeps } from "../runtime/index.js";
import { koreLedgerCopy } from "./ledger-copy-kore.js";
import { ledgerCopyCommand } from "./ledger-copy-commands.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  readOverlay: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  copyStageLedger: vi.fn(),
}));
vi.mock("./ledger-copy-kore.js", () => ({ koreLedgerCopy: vi.fn() }));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const MAIN = "/repo";
const OVERLAY = { environment: "vps", text: "{}", features: {} };
const COPY = { copy: vi.fn() };

function harness() {
  const out: string[] = [];
  const err: string[] = [];
  const fs = { marker: "fs" };
  const runner = { marker: "runner" };
  const deps = {
    root: () => Promise.resolve("/repo/.claude/worktrees/lane"),
    runner,
    fs,
    env: {},
    cwd: MAIN,
    stdin: () => Promise.resolve(""),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  return { deps, fs, runner, out, err };
}

function run(deps: CliDeps, json = false) {
  return ledgerCopyCommand.run({ json, options: {}, deps });
}

beforeEach(() => {
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(readOverlay).mockResolvedValue(OVERLAY as never);
  vi.mocked(koreLedgerCopy).mockReturnValue(COPY);
  vi.mocked(copyStageLedger).mockResolvedValue({ status: "copied" });
});

describe("harness ledger copy wires the vps overlay, the main checkout and kore's copy together", () => {
  it("reads the vps overlay and copies from the main checkout, not the worktree", async () => {
    const h = harness();

    expect(await run(h.deps)).toBe(0);
    expect(readOverlay).toHaveBeenCalledWith(h.fs, MAIN, "vps");
    expect(koreLedgerCopy).toHaveBeenCalledWith(h.runner, MAIN, "vps");
    expect(copyStageLedger).toHaveBeenCalledWith(OVERLAY, h.fs, MAIN, COPY);
  });

  it("prints the named skip the copy returns, and exits 0", async () => {
    vi.mocked(copyStageLedger).mockResolvedValue({
      status: "skipped",
      message: "ledger-offsite-copy is off in vps",
    });
    const h = harness();

    expect(await run(h.deps)).toBe(0);
    expect(h.out.join("")).toBe(
      "stage ledger copy skipped: ledger-offsite-copy is off in vps\n",
    );
  });

  it("prints the copy as a line, or as one JSON object with the environment", async () => {
    const plain = harness();
    await run(plain.deps);
    expect(plain.out.join("")).toBe("stage ledger copied to vps\n");

    const json = harness();
    await run(json.deps, true);
    expect(JSON.parse(json.out.join(""))).toEqual({
      environment: "vps",
      status: "copied",
    });
  });

  it("prints the freshness warning on stderr beside the copy line, and still exits 0", async () => {
    vi.mocked(copyStageLedger).mockResolvedValue({
      status: "copied",
      warning: "the newest verified stage ledger copy is old",
    });
    const h = harness();

    expect(await run(h.deps)).toBe(0);
    expect(h.out.join("")).toBe("stage ledger copied to vps\n");
    expect(h.err.join("")).toBe(
      "warning: the newest verified stage ledger copy is old\n",
    );
  });

  it("carries the freshness warning in the JSON object with the copy", async () => {
    vi.mocked(copyStageLedger).mockResolvedValue({
      status: "copied",
      warning: "the newest verified stage ledger copy is old",
    });
    const h = harness();

    expect(await run(h.deps, true)).toBe(0);
    expect(JSON.parse(h.out.join(""))).toEqual({
      environment: "vps",
      status: "copied",
      warning: "the newest verified stage ledger copy is old",
    });
  });

  it("prints the skip as JSON with its message", async () => {
    vi.mocked(copyStageLedger).mockResolvedValue({
      status: "skipped",
      message: "ledger-offsite-copy is off in vps",
    });
    const h = harness();

    expect(await run(h.deps, true)).toBe(0);
    expect(JSON.parse(h.out.join(""))).toEqual({
      environment: "vps",
      status: "skipped",
      message: "ledger-offsite-copy is off in vps",
    });
  });
});

describe("harness ledger copy refuses with an actionable message, and exits 1", () => {
  it("refuses when the main checkout cannot be found, and reads nothing", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);
    const h = harness();

    expect(await run(h.deps)).toBe(1);
    expect(h.err.join("")).toContain("Cannot find the main checkout root");
    expect(readOverlay).not.toHaveBeenCalled();
    expect(copyStageLedger).not.toHaveBeenCalled();
  });

  it("names a flag error from the overlay as the failure", async () => {
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError('No environment "vps" has an overlay'),
    );
    const h = harness();

    expect(await run(h.deps)).toBe(1);
    expect(h.err.join("")).toContain('No environment "vps" has an overlay');
  });

  it("names a command error from the copy as the failure, as JSON when asked", async () => {
    vi.mocked(copyStageLedger).mockRejectedValue(
      new CommandError("kore is not built in /repo"),
    );
    const h = harness();

    expect(await run(h.deps, true)).toBe(1);
    expect(h.err.join("")).toContain(
      JSON.stringify({ error: "kore is not built in /repo" }),
    );
  });

  it("rethrows an error that is not expected, so it is not hidden", async () => {
    vi.mocked(copyStageLedger).mockRejectedValue(new Error("disk on fire"));
    const h = harness();

    await expect(run(h.deps)).rejects.toThrow("disk on fire");
  });
});
