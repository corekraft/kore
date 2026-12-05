import { beforeEach, describe, expect, it, vi } from "vitest";
import { cliBuilt } from "../judge/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { MemoryFileSystem } from "../testing/index.js";
import { ledgerCopyCommand } from "./ledger-copy-commands.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  cliBuilt: vi.fn(),
}));

const ROOT = "/repo";
const OVERLAY = "/repo/infra/environments/vps/environment.yaml";
const LOCAL_OVERLAY = "/repo/infra/environments/local/environment.yaml";
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LEDGER_TEXT = '{"kind":"platform.rolled-out"}\n';
const KORE_CLI = "/repo/tools/kore/dist/src/cli/cli.js";
const REASON_OFF =
  "database-backups is off in vps; the stage ledger copy runs only where that flag is on, so nothing was read or copied";
const SKIP_OFF = `stage ledger copy skipped: ${REASON_OFF}`;
const TARGET = JSON.stringify({
  features: { "database-backups": true },
  backup: { target: { kind: "interim" } },
});
const OFF = JSON.stringify({
  features: { "database-backups": false },
  backup: { target: { kind: "interim" } },
});
const NO_TARGET = JSON.stringify({ features: { "database-backups": true } });

interface Harness {
  fs: MemoryFileSystem;
  runner: { run: ReturnType<typeof vi.fn> };
  out: string[];
  err: string[];
  deps: CliDeps;
}

function setUp(
  overlay: string | undefined,
  options: { ledger?: boolean; code?: number; stderr?: string } = {},
): Harness {
  const fs = new MemoryFileSystem();
  if (overlay !== undefined) {
    fs.files.set(OVERLAY, overlay);
  }
  if (options.ledger !== false) {
    fs.files.set(LEDGER, LEDGER_TEXT);
  }
  const runner = {
    run: vi.fn(() =>
      Promise.resolve({
        stdout: "",
        stderr: options.stderr ?? "",
        code: options.code ?? 0,
      }),
    ),
  };
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    root: () => Promise.resolve(ROOT),
    runner,
    fs,
    env: {},
    cwd: ROOT,
    stdin: () => Promise.resolve(""),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  return { fs, runner, out, err, deps };
}

function contextOf(deps: CliDeps, json = false): CommandContext {
  return { json, options: {}, deps };
}

beforeEach(() => {
  vi.mocked(cliBuilt).mockResolvedValue(true);
});

describe("harness ledger copy skips with the named reason while database-backups is off in vps", () => {
  it("prints the skip, exits 0, and runs no kore command and reads no ledger", async () => {
    const h = setUp(OFF);
    const readFile = vi.spyOn(h.fs, "readFile");

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(0);
    expect(h.out.join("")).toBe(`${SKIP_OFF}\n`);
    expect(h.runner.run).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalledWith(LEDGER);
  });

  it("reads the vps overlay and never the local one", async () => {
    const h = setUp(OFF);
    h.fs.files.set(LOCAL_OVERLAY, TARGET);
    const readFile = vi.spyOn(h.fs, "readFile");

    await ledgerCopyCommand.run(contextOf(h.deps));

    expect(readFile).toHaveBeenCalledWith(OVERLAY);
    expect(readFile).not.toHaveBeenCalledWith(LOCAL_OVERLAY);
  });

  it("names the skip as a JSON object with the environment and a status", async () => {
    const h = setUp(OFF);

    const code = await ledgerCopyCommand.run(contextOf(h.deps, true));

    expect(code).toBe(0);
    expect(JSON.parse(h.out.join(""))).toEqual({
      environment: "vps",
      status: "skipped",
      message: REASON_OFF,
    });
  });

  it("names a missing backup target as the skip, and copies nothing", async () => {
    const h = setUp(NO_TARGET);

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(0);
    expect(h.out.join("")).toContain(
      "backup.target is not declared in vps; declare it in the overlay",
    );
    expect(h.runner.run).not.toHaveBeenCalled();
  });
});

describe("harness ledger copy runs kore's backup ledger-copy once a day while database-backups is on in vps", () => {
  it("hands the ledger to the kore CLI on stdin, names vps, and prints the copy", async () => {
    const h = setUp(TARGET);

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(0);
    expect(h.runner.run).toHaveBeenCalledTimes(1);
    expect(h.runner.run).toHaveBeenCalledWith(
      "node",
      [KORE_CLI, "backup", "ledger-copy", "--environment", "vps"],
      { cwd: ROOT, input: LEDGER_TEXT },
    );
    expect(h.out.join("")).toBe("stage ledger copied to vps\n");
  });

  it("prints the copy as a JSON object with the environment and a copied status", async () => {
    const h = setUp(TARGET);

    await ledgerCopyCommand.run(contextOf(h.deps, true));

    expect(JSON.parse(h.out.join(""))).toEqual({
      environment: "vps",
      status: "copied",
    });
  });

  it("refuses with the build command while kore is not built, and runs nothing", async () => {
    vi.mocked(cliBuilt).mockResolvedValue(false);
    const h = setUp(TARGET);

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(1);
    expect(h.err.join("")).toContain("npm --prefix tools/kore run build");
    expect(h.runner.run).not.toHaveBeenCalled();
  });

  it("names the kore command and its stderr when kore exits non-zero, and exits 1", async () => {
    const h = setUp(TARGET, {
      code: 1,
      stderr: "backup: no such environment\n",
    });

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(1);
    expect(h.err.join("")).toContain(
      "kore backup ledger-copy --environment vps exited 1: backup: no such environment",
    );
    expect(h.out.join("")).not.toContain("copied");
  });

  it("exits 1 naming the missing ledger, and runs no kore command", async () => {
    const h = setUp(TARGET, { ledger: false });

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(1);
    expect(h.err.join("")).toContain(`no stage ledger at ${LEDGER}`);
    expect(h.runner.run).not.toHaveBeenCalled();
  });
});
