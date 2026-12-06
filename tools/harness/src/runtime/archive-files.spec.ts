import { createReadStream, createWriteStream } from "node:fs";
import { rename } from "node:fs/promises";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip, gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { nodeArchiveFiles } from "./archive-files.js";

const { readableFrom } = vi.hoisted(() => ({ readableFrom: vi.fn() }));

vi.mock("node:fs", () => ({
  createReadStream: vi.fn(),
  createWriteStream: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({ rename: vi.fn() }));
vi.mock("node:readline", () => ({ createInterface: vi.fn() }));
vi.mock("node:stream", () => ({ Readable: { from: readableFrom } }));
vi.mock("node:stream/promises", () => ({ pipeline: vi.fn() }));
vi.mock("node:zlib", () => ({
  createGunzip: vi.fn(),
  createGzip: vi.fn(),
  gzipSync: vi.fn(),
}));

type Source = ReturnType<typeof createReadStream>;

function fakeSource() {
  return { on: vi.fn(), pipe: vi.fn(), destroy: vi.fn() };
}

function fakeGunzip() {
  return { destroy: vi.fn() };
}

async function* linesOf(...lines: string[]): AsyncGenerator<string> {
  yield* lines;
}

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) {
    out.push(item);
  }
  return out;
}

function gunzipping(lines: AsyncIterable<string>) {
  const source = fakeSource();
  const gunzip = fakeGunzip();
  vi.mocked(createReadStream).mockReturnValue(source as unknown as Source);
  vi.mocked(createGunzip).mockReturnValue(gunzip as never);
  vi.mocked(createInterface).mockReturnValue(lines as never);
  return { source, gunzip };
}

describe("nodeArchiveFiles.gunzipLines reads the lines of a gzip file", () => {
  it("yields the lines the decompressed file holds, read through gunzip", async () => {
    const { source, gunzip } = gunzipping(linesOf("a", "b"));
    expect(await collect(nodeArchiveFiles.gunzipLines("/archive"))).toEqual([
      "a",
      "b",
    ]);
    expect(createReadStream).toHaveBeenCalledWith("/archive");
    expect(source.pipe).toHaveBeenCalledWith(gunzip);
    expect(createInterface).toHaveBeenCalledWith({
      input: gunzip,
      crlfDelay: Infinity,
    });
  });

  it("releases the file and the decompressor once every line is read", async () => {
    const { source, gunzip } = gunzipping(linesOf("a"));
    await collect(nodeArchiveFiles.gunzipLines("/archive"));
    expect(source.destroy).toHaveBeenCalledTimes(1);
    expect(gunzip.destroy).toHaveBeenCalledWith();
  });

  it("releases the file and the decompressor when the reader stops early", async () => {
    const { source, gunzip } = gunzipping(linesOf("a", "b"));
    const lines = nodeArchiveFiles
      .gunzipLines("/archive")
      [Symbol.asyncIterator]();
    expect(await lines.next()).toEqual({ value: "a", done: false });
    await lines.return?.(undefined);
    expect(source.destroy).toHaveBeenCalledTimes(1);
    expect(gunzip.destroy).toHaveBeenCalledWith();
  });

  it("passes a read error on the file to the decompressor, so the lines fail", async () => {
    const { source, gunzip } = gunzipping(linesOf());
    await collect(nodeArchiveFiles.gunzipLines("/archive"));
    const failure = new Error("EIO");
    const registered = source.on.mock.calls.find(
      ([event]) => event === "error",
    );
    if (registered === undefined) {
      throw new Error("the file was read without an error listener");
    }
    (registered[1] as (error: Error) => void)(failure);
    expect(gunzip.destroy).toHaveBeenCalledWith(failure);
  });
});

describe("nodeArchiveFiles.gzipLines writes lines to a gzip file, one per line", () => {
  it("pipes each line, with its newline, through gzip into the file", async () => {
    const readable = { kind: "readable" };
    const gzip = { kind: "gzip" };
    const writable = { kind: "writable" };
    readableFrom.mockReturnValue(readable);
    vi.mocked(createGzip).mockReturnValue(gzip as never);
    vi.mocked(createWriteStream).mockReturnValue(writable as never);
    await nodeArchiveFiles.gzipLines("/archive", linesOf("a", "b"));
    expect(createWriteStream).toHaveBeenCalledWith("/archive");
    expect(pipeline).toHaveBeenCalledWith(readable, gzip, writable);
    const [written] = readableFrom.mock.calls[0] as [AsyncIterable<string>];
    expect(await collect(written)).toEqual(["a\n", "b\n"]);
  });
});

describe("nodeArchiveFiles sizes and moves archive files", () => {
  it("gzipBytes reports the compressed size of the text", () => {
    vi.mocked(gzipSync).mockReturnValue(Buffer.alloc(7));
    expect(nodeArchiveFiles.gzipBytes("some text")).toBe(7);
    expect(gzipSync).toHaveBeenCalledWith("some text");
  });

  it("rename moves a file from one path to another", async () => {
    vi.mocked(rename).mockResolvedValue(undefined);
    await nodeArchiveFiles.rename("/from", "/to");
    expect(rename).toHaveBeenCalledWith("/from", "/to");
  });
});
