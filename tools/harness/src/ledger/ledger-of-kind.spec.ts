import { describe, expect, it, vi } from "vitest";
import { parseEvent } from "./schema.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  passStableRead,
  withCode,
} from "./ledger-support.js";
import { Ledger } from "./ledger.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-format.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./archive-format.js")>()),
  cutoffMs: vi.fn(),
}));
vi.mock("./archive-store.js");
vi.mock("./schema.js");

function setup() {
  const fs = fakeFileSystem();
  passStableRead();
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH);
  return { fs, ledger };
}

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

function acceptEverything() {
  vi.mocked(parseEvent).mockImplementation((value) => ({
    ok: true,
    event: value as never,
  }));
}

function readsFailWith(fs: ReturnType<typeof fakeFileSystem>, error: Error) {
  fs.readLines.mockImplementation(() => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }),
  }));
}

describe("Ledger.listOfKind returns the events of one kind", () => {
  it("returns the events of the kind, in file order, and no other", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      [
        '{"kind":"decision.defaulted","number":1}',
        '{"kind":"tool.start"}',
        '{"kind":"decision.defaulted","number":2}',
        "",
      ].join("\n"),
    );
    acceptEverything();

    expect(await ledger.listOfKind("decision.defaulted")).toEqual([
      { kind: "decision.defaulted", number: 1 },
      { kind: "decision.defaulted", number: 2 },
    ]);
  });

  it("validates only the lines of the kind, so the other kinds are never parsed", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      [
        '{"kind":"tool.start"}',
        '{"kind":"decision.defaulted","number":1}',
        '{"kind":"tool.end"}',
      ].join("\n"),
    );
    acceptEverything();

    await ledger.listOfKind("decision.defaulted");

    expect(vi.mocked(parseEvent).mock.calls).toEqual([
      [{ kind: "decision.defaulted", number: 1 }, "stored"],
    ]);
  });
});

describe("Ledger.listOfKind on malformed lines and unreadable files", () => {
  it("drops a line that is not JSON, and a line of the kind that fails validation", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      [
        "not json",
        '{"kind":"decision.defaulted","number":0}',
        '{"kind":"decision.defaulted","number":3}',
      ].join("\n"),
    );
    vi.mocked(parseEvent).mockImplementation((value) =>
      (value as { number: number }).number === 3
        ? { ok: true, event: value as never }
        : { ok: false, field: "number", message: "bad" },
    );

    expect(await ledger.listOfKind("decision.defaulted")).toEqual([
      { kind: "decision.defaulted", number: 3 },
    ]);
  });

  it("returns nothing, without error, when the ledger does not exist", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("ENOENT"));

    expect(await ledger.listOfKind("decision.defaulted")).toEqual([]);
  });

  it("rethrows a read error other than a missing file", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("EACCES", "EACCES"));

    await expect(ledger.listOfKind("decision.defaulted")).rejects.toThrow(
      "EACCES",
    );
  });
});
