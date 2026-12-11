import { vi, type Mock } from "vitest";
import type {
  Clock,
  FileSystem,
  IdSource,
  RunResult,
  Runner,
} from "../runtime/index.js";
import { stableRead } from "./archive-store.js";
import { withAppendLock } from "./append-lock.js";
import { history } from "./history.js";
import type { Ledger, RecordResult } from "./ledger.js";
import type { PollIndex } from "./poll-index.js";
import type { EventInput, LedgerEvent } from "./schema.js";

export const PATH = "/repo/.kore/state/ledger.jsonl";
export const NOW = "2026-01-02T03:00:00.000Z";

export type FakeRunner = { run: Mock<Runner["run"]> };

export function fakeRunner(): FakeRunner {
  return { run: vi.fn<Runner["run"]>() };
}

export type FakeFileSystem = { [K in keyof FileSystem]: Mock<FileSystem[K]> };

export function fakeFileSystem(): FakeFileSystem {
  return {
    readFile: vi.fn<FileSystem["readFile"]>(),
    readLines: vi.fn<FileSystem["readLines"]>(),
    writeFile: vi.fn<FileSystem["writeFile"]>(),
    createFile: vi.fn<FileSystem["createFile"]>(),
    appendFile: vi.fn<FileSystem["appendFile"]>(),
    exists: vi.fn<FileSystem["exists"]>(),
    readdir: vi.fn<FileSystem["readdir"]>(() => Promise.resolve([])),
    remove: vi.fn<FileSystem["remove"]>(),
    readlink: vi.fn<FileSystem["readlink"]>(),
    mtimeMs: vi.fn<FileSystem["mtimeMs"]>(),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(),
    readHead: vi.fn<FileSystem["readHead"]>(),
    readFrom: vi.fn<FileSystem["readFrom"]>(),
    hasGlobMatch: vi.fn<FileSystem["hasGlobMatch"]>(),
  };
}

export interface FakeClock {
  now: Mock<Clock["now"]>;
  sleep: Mock<Clock["sleep"]>;
}

export function fakeClock(at = NOW): FakeClock {
  return {
    now: vi.fn<Clock["now"]>(() => new Date(at)),
    sleep: vi.fn<Clock["sleep"]>(),
  };
}

export function fakeIds(first = "id-1"): { next: Mock<IdSource["next"]> } {
  return { next: vi.fn<IdSource["next"]>(() => first) };
}

export const indexOf = (events: LedgerEvent[]): PollIndex => ({
  githubIds: new Set(
    events.filter((e) => e.source === "github").map((e) => e.id),
  ),
  latestGithub: events.filter((e) => e.source === "github"),
  decided: events
    .filter((e) => e.kind.startsWith("decision."))
    .map((e) => ({ number: e.number as number })),
});

export interface FakeLedger {
  ledger: Ledger;
  list: Mock<Ledger["list"]>;
  record: Mock<(input: EventInput) => Promise<RecordResult>>;
}

export function fakeLedger(): FakeLedger {
  const list = vi.fn<Ledger["list"]>();
  const record = vi.fn<(input: EventInput) => Promise<RecordResult>>();
  const ledger = { path: PATH, list, record } as unknown as Ledger;
  return { ledger, list, record };
}

export function recordsEverything(record: FakeLedger["record"]) {
  record.mockImplementation((input) =>
    Promise.resolve({
      ok: true,
      event: { ...input, schema: 1, recordedAt: NOW } as LedgerEvent,
    }),
  );
}

export const ok = (stdout: string): RunResult => ({
  stdout,
  stderr: "",
  code: 0,
});

export const failed = (code: number, stderr: string): RunResult => ({
  stdout: "",
  stderr,
  code,
});

export function withCode(code: string, message = code): Error {
  return Object.assign(new Error(message), { code });
}

export function passStableRead(): void {
  vi.mocked(stableRead).mockImplementation((_fs, _clock, _path, read) =>
    read(),
  );
}

export function passAppendLock(): void {
  vi.mocked(withAppendLock).mockImplementation((_fs, _clock, _path, body) =>
    body(),
  );
}

export function historyOfLiveLines(): void {
  vi.mocked(history).mockImplementation(async function* (_archived, live) {
    let position = 0;
    for await (const line of live) {
      if (line !== "") {
        yield { from: "live", position, line };
        position += 1;
      }
    }
  });
}
