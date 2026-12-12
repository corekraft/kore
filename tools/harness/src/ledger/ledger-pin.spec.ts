import { describe, expect, it, vi } from "vitest";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  passStableRead,
  withCode,
} from "./ledger-support.js";
import { LedgerPin } from "./ledger.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-format.js");
vi.mock("./archive-store.js");
vi.mock("./append-lock.js");
vi.mock("./history.js");
vi.mock("./schema.js");
vi.mock("./stored-line.js");

function setup() {
  const fs = fakeFileSystem();
  passStableRead();
  const pin = new LedgerPin(fs, fakeClock(), PATH);
  return { fs, pin };
}

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

describe("LedgerPin gives the ledger's lines, reading the file once", () => {
  it("reads the file once and gives the same lines to every later call", async () => {
    const { fs, pin } = setup();
    fileOf(fs, "a\nb");

    expect(await pin.lines()).toEqual(["a", "b"]);
    expect(await pin.lines()).toEqual(["a", "b"]);
    expect(fs.readLines).toHaveBeenCalledTimes(1);
  });

  it("gives a line kept after the first read to the next call", async () => {
    const { fs, pin } = setup();
    fileOf(fs, "a");

    await pin.lines();
    pin.keep("c");

    expect(await pin.lines()).toEqual(["a", "c"]);
    expect(fs.readLines).toHaveBeenCalledTimes(1);
  });

  it("drops a line kept before the first read, because the file already holds it", async () => {
    const { fs, pin } = setup();
    fileOf(fs, "a");

    pin.keep("x");

    expect(await pin.lines()).toEqual(["a"]);
  });

  it("gives no lines for an absent ledger, and does not fail", async () => {
    const { fs, pin } = setup();
    fs.readLines.mockImplementation(() => {
      throw withCode("ENOENT");
    });

    expect(await pin.lines()).toEqual([]);
  });
});
