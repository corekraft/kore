import { vi } from "vitest";
import type { Ledger, LedgerEvent, RecordResult } from "../ledger/index.js";
import type { CliDeps, CommandContext, FileSystem } from "../runtime/index.js";

export const NOW = "2026-01-02T03:04:05.000Z";

export function fakeContext(overrides: Partial<CommandContext> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const writeFile = vi.fn<FileSystem["writeFile"]>(() => Promise.resolve());
  const deps: CliDeps = {
    runner: {
      run: () => Promise.reject(new Error("the flag command runs no process")),
    },
    clock: { now: () => new Date(NOW), sleep: () => Promise.resolve() },
    fs: {
      writeFile,
      exists: vi.fn(() => Promise.resolve(false)),
      readFile: vi.fn(() => Promise.resolve("")),
    } as unknown as FileSystem,
    root: () => Promise.resolve("/repo"),
    ids: { next: () => "id-1" },
    env: {},
    cwd: "/repo",
    stdin: () => Promise.resolve(""),
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  const context: CommandContext = {
    json: false,
    options: {},
    deps,
    ...overrides,
  };
  return {
    context,
    deps,
    writeFile,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

export function depsWith(fakes: Record<string, unknown>): CliDeps {
  return fakes as unknown as CliDeps;
}

export function contextWith(
  fakes: Record<string, unknown>,
  options: Record<string, string | boolean> = {},
  json = false,
  operand?: string,
): CommandContext {
  return { json, options, operand, deps: depsWith(fakes) };
}

export function fakeLedger(
  listed: Partial<LedgerEvent>[] = [],
  record: Awaited<ReturnType<Ledger["record"]>> = {
    ok: true,
    event: {} as LedgerEvent,
  },
  skipped = 0,
) {
  const list = vi.fn<Ledger["list"]>(() =>
    Promise.resolve({
      events: listed as LedgerEvent[],
      skipped,
    }),
  );
  const listOfKind = vi.fn<Ledger["listOfKind"]>(() =>
    Promise.resolve(listed as LedgerEvent[]),
  );
  const write = vi.fn<(input: { label?: string }) => Promise<RecordResult>>(
    () => Promise.resolve(record),
  );
  return {
    ledger: { list, listOfKind, record: write } as unknown as Ledger,
    write,
    list,
    listOfKind,
  };
}
