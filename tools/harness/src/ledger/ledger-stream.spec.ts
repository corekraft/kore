import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  historyOfLiveLines,
  withCode,
} from "./ledger-support.js";
import { Ledger, type LedgerLine } from "./ledger.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-format.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./archive-format.js")>()),
  cutoffMs: vi.fn(),
}));
vi.mock("./archive-store.js");
vi.mock("./history.js");
vi.mock("./schema.js");
vi.mock("./stored-line.js");

function setup() {
  const fs = fakeFileSystem();
  historyOfLiveLines();
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH);
  return { fs, ledger };
}

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

function readsFailWith(fs: ReturnType<typeof fakeFileSystem>, error: Error) {
  fs.readLines.mockImplementation(() => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }),
  }));
}

function acceptAsStored() {
  vi.mocked(parseStoredLine).mockImplementation(
    (line) => JSON.parse(line) as LedgerEvent,
  );
}

async function collect(
  lines: AsyncIterable<LedgerLine>,
): Promise<LedgerLine[]> {
  const out: LedgerLine[] = [];
  for await (const line of lines) {
    out.push(line);
  }
  return out;
}

describe("Ledger.stream", () => {
  it("yields each stored event in file order, reading the file line by line", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, '{"id":"e1"}\n{"id":"e2"}\n');
    acceptAsStored();
    expect(await collect(ledger.stream({}))).toEqual([
      { event: { id: "e1" } },
      { event: { id: "e2" } },
    ]);
    expect(fs.readLines.mock.calls).toEqual([[PATH]]);
  });

  it("parses and yields a line before it reads the next, and never reads the file whole", async () => {
    const { fs, ledger } = setup();
    const steps: string[] = [];
    fs.readLines.mockImplementation(async function* () {
      for (const id of ["e1", "e2"]) {
        steps.push(`read ${id}`);
        yield JSON.stringify({ id });
      }
    });
    vi.mocked(parseStoredLine).mockImplementation((line) => {
      const event = JSON.parse(line) as LedgerEvent;
      steps.push(`parse ${event.id}`);
      return event;
    });
    for await (const line of ledger.stream({})) {
      steps.push(`yield ${JSON.stringify(line)}`);
    }
    expect(steps).toEqual([
      "read e1",
      "parse e1",
      'yield {"event":{"id":"e1"}}',
      "read e2",
      "parse e2",
      'yield {"event":{"id":"e2"}}',
    ]);
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("yields a skipped marker, in file order, for each line the stored-line parser refuses", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, 'not json\n{"id":"bad"}\n{"id":"e1"}\n');
    vi.mocked(parseStoredLine).mockImplementation((line) =>
      line === '{"id":"e1"}' ? (JSON.parse(line) as LedgerEvent) : undefined,
    );
    expect(await collect(ledger.stream({}))).toEqual([
      { skipped: true },
      { skipped: true },
      { event: { id: "e1" } },
    ]);
  });

  it("yields skipped markers under a filter, and withholds the events the filter does not match", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      '{"id":"e1","session":"s1"}\nnot json\n{"id":"e2","session":"s2"}\n',
    );
    vi.mocked(parseStoredLine).mockImplementation((line) =>
      line === "not json" ? undefined : (JSON.parse(line) as LedgerEvent),
    );
    expect(await collect(ledger.stream({ session: "s1" }))).toEqual([
      { event: { id: "e1", session: "s1" } },
      { skipped: true },
    ]);
  });
});

describe("Ledger.stream when the file cannot be read", () => {
  it("yields nothing, without error, when the ledger does not exist", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("ENOENT"));
    expect(await collect(ledger.stream({}))).toEqual([]);
  });

  it("rethrows a read error other than a missing file", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("EACCES", "EACCES"));
    await expect(collect(ledger.stream({}))).rejects.toThrow("EACCES");
  });
});
