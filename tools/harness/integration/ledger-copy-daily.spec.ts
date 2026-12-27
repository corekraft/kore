import { beforeEach, describe, expect, it, vi } from "vitest";
import { domains } from "../src/cli/index.js";
import { cliBuilt } from "../src/judge/index.js";
import type {
  Command,
  CliDeps,
  CommandContext,
  Runner,
} from "../src/runtime/index.js";
import { MemoryFileSystem } from "../src/testing/index.js";

const ledgerCopyCommand = domains.ledger["copy"] as Command;

vi.mock("../src/judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/judge/index.js")>()),
  cliBuilt: vi.fn(),
}));

const MAIN = "/repo";
const WORKTREE = "/repo/.claude/worktrees/lane";
const OVERLAY = `${MAIN}/infra/environments/vps/environment.yaml`;
const LOCAL_OVERLAY = `${MAIN}/infra/environments/local/environment.yaml`;
const LEDGER = `${MAIN}/.kore/state/ledger.jsonl`;
const LEDGER_TEXT = '{"kind":"platform.rolled-out"}\n';
const KORE_CLI = `${MAIN}/tools/kore/dist/src/cli/cli.js`;
const REASON_OFF =
  "ledger-offsite-copy is off in vps; the stage ledger copy runs only where that flag is on, so nothing was read or copied";
const TARGET = JSON.stringify({
  features: { "ledger-offsite-copy": true },
  backup: { target: { kind: "interim" } },
});
const OFF = JSON.stringify({
  features: { "ledger-offsite-copy": false },
  backup: { target: { kind: "interim" } },
});

interface Scripted {
  run: ReturnType<typeof vi.fn>;
  kore(): unknown[][];
}

function scripted(
  options: { code?: number; stderr?: string; git?: string } = {},
): Scripted {
  const run = vi.fn((command: string) =>
    Promise.resolve(
      command === "git"
        ? { stdout: `${options.git ?? `${MAIN}/.git`}\n`, stderr: "", code: 0 }
        : {
            stdout:
              command === "node"
                ? '{"status":"copied","environment":"vps","bucket":"backups"}\n'
                : "",
            stderr: options.stderr ?? "",
            code: options.code ?? 0,
          },
    ),
  );
  return {
    run,
    kore: () => run.mock.calls.filter(([command]) => command === "node"),
  };
}

function harness(
  overlay: string | undefined,
  options: {
    root?: string;
    code?: number;
    stderr?: string;
    git?: string;
  } = {},
) {
  const fs = new MemoryFileSystem();
  if (overlay !== undefined) {
    fs.files.set(OVERLAY, overlay);
  }
  fs.files.set(LEDGER, LEDGER_TEXT);
  const runner = scripted(options);
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    root: () => Promise.resolve(options.root ?? MAIN),
    runner: runner as unknown as Runner,
    fs,
    env: {},
    cwd: MAIN,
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

describe("the daily run skips with the named reason while ledger-offsite-copy is off in vps", () => {
  it("prints the skip, exits 0, and runs no kore command and reads no ledger", async () => {
    const h = harness(OFF);
    const readFile = vi.spyOn(h.fs, "readFile");

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(0);
    expect(h.out.join("")).toBe(`stage ledger copy skipped: ${REASON_OFF}\n`);
    expect(h.runner.kore()).toHaveLength(0);
    expect(readFile).not.toHaveBeenCalledWith(LEDGER);
  });

  it("reads the vps overlay and never the local one", async () => {
    const h = harness(OFF);
    h.fs.files.set(LOCAL_OVERLAY, TARGET);
    const readFile = vi.spyOn(h.fs, "readFile");

    await ledgerCopyCommand.run(contextOf(h.deps));

    expect(readFile).toHaveBeenCalledWith(OVERLAY);
    expect(readFile).not.toHaveBeenCalledWith(LOCAL_OVERLAY);
  });
});

describe("the daily run copies through kore's backup ledger-copy while ledger-offsite-copy is on in vps", () => {
  it("hands the ledger to the kore CLI on stdin, names vps, and prints the copy", async () => {
    const h = harness(TARGET);

    const code = await ledgerCopyCommand.run(contextOf(h.deps));

    expect(code).toBe(0);
    expect(h.runner.kore()).toEqual([
      [
        "node",
        [KORE_CLI, "backup", "ledger-copy", "--environment", "vps", "--json"],
        { cwd: MAIN, input: LEDGER_TEXT },
      ],
    ]);
    expect(h.out.join("")).toBe("stage ledger copied to vps\n");
  });

  it("names a missing backup target as the skip, and copies nothing", async () => {
    const h = harness(
      JSON.stringify({ features: { "ledger-offsite-copy": true } }),
    );

    expect(await ledgerCopyCommand.run(contextOf(h.deps))).toBe(0);
    expect(h.out.join("")).toContain("backup.target is not declared in vps");
    expect(h.runner.kore()).toHaveLength(0);
  });
});

describe("the daily run reads the shared ledger from the main checkout, even from a worktree", () => {
  it("reads the overlay, the ledger and the copy from the main checkout, not the worktree", async () => {
    const h = harness(TARGET, { root: WORKTREE });
    const readFile = vi.spyOn(h.fs, "readFile");

    expect(await ledgerCopyCommand.run(contextOf(h.deps))).toBe(0);
    expect(readFile).toHaveBeenCalledWith(OVERLAY);
    expect(readFile).toHaveBeenCalledWith(LEDGER);
    expect(h.runner.kore()).toEqual([
      [
        "node",
        [KORE_CLI, "backup", "ledger-copy", "--environment", "vps", "--json"],
        { cwd: MAIN, input: LEDGER_TEXT },
      ],
    ]);
  });
});
