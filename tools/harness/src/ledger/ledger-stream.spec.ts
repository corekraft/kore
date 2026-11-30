import { describe, expect, it, vi } from "vitest";
import { parseEvent } from "./schema.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  withCode,
} from "./ledger-support.js";
import { Ledger, type LedgerLine } from "./ledger.js";

vi.mock("./schema.js");

/** A ledger over fakes: `parseEvent` is mocked, so it accepts whatever the spec says. */
function setup() {
  const fs = fakeFileSystem();
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH);
  return { fs, ledger };
}

/** A file of the given lines, read one at a time through the fake's readLines. */
function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

/** A read that rejects on its first next(), as node's fs does for a missing or unreadable file. */
function readsFailWith(fs: ReturnType<typeof fakeFileSystem>, error: Error) {
  fs.readLines.mockImplementation(() => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }),
  }));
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
    vi.mocked(parseEvent).mockImplementation((value) => ({
      ok: true,
      event: value as never,
    }));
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
    vi.mocked(parseEvent).mockImplementation((value) => {
      steps.push(`parse ${(value as { id: string }).id}`);
      return { ok: true, event: value as never };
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

  it("yields a skipped marker, in file order, for each line that is not a stored event", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, 'not json\n{"id":"bad"}\n{"id":"e1"}\n');
    vi.mocked(parseEvent).mockImplementation((value) =>
      (value as { id: string }).id === "e1"
        ? { ok: true, event: value as never }
        : { ok: false, field: "id", message: "bad" },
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
    vi.mocked(parseEvent).mockImplementation((value) => ({
      ok: true,
      event: value as never,
    }));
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
