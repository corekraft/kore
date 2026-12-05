import { beforeEach, describe, expect, it, vi } from "vitest";
import { extendSpan, parseLine, readTranscript } from "./retro-transcript.js";
import { indexTranscripts, transcriptSource } from "./retro-transcripts.js";
import { fakeFs, port } from "./retro-transcripts-support.js";

vi.mock("./retro-transcript.js", () => ({
  extendSpan: vi.fn(),
  parseLine: vi.fn(),
  readTranscript: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(parseLine).mockImplementation((raw, line) => {
    if (raw.trim() === "") {
      return null;
    }
    return raw === "not json" ? "skipped" : { line, timestamp: raw };
  });
  vi.mocked(extendSpan).mockImplementation((span) =>
    Object.assign(span, { first: "F", last: "L" }),
  );
});

describe("indexTranscripts", () => {
  it("keeps the fuller copy of a session resumed in two directories, sorted by id, and only .jsonl files, without reading any whole file", async () => {
    const fs = fakeFs({
      dirs: {
        "/a": ["s2.jsonl", "s1.jsonl"],
        "/b": ["s1.jsonl", "notes.txt"],
      },
      files: {
        "/a/s2.jsonl": '{"n":1}\n',
        "/a/s1.jsonl": "short\n",
        "/b/s1.jsonl": "a much longer copy\n",
      },
    });
    const index = await indexTranscripts(port(fs), ["/a", "/b"]);
    expect(index.map(({ id, path }) => ({ id, path }))).toEqual([
      { id: "s1", path: "/b/s1.jsonl" },
      { id: "s2", path: "/a/s2.jsonl" },
    ]);
    expect(fs.readLines).not.toHaveBeenCalledWith("/b/notes.txt");
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("parses each line once and widens the span with each event it keeps, skipping lines it cannot use", async () => {
    const text = "stamp A\nnot json\n\nstamp B\n";
    const fs = fakeFs({
      dirs: { "/a": ["s1.jsonl"] },
      files: { "/a/s1.jsonl": text },
    });
    expect(await indexTranscripts(port(fs), ["/a"])).toEqual([
      {
        id: "s1",
        path: "/a/s1.jsonl",
        chars: text.length,
        first: "F",
        last: "L",
      },
    ]);
    expect(vi.mocked(parseLine).mock.calls).toEqual([
      ["stamp A", 1],
      ["not json", 2],
      ["", 3],
      ["stamp B", 4],
    ]);
    expect(vi.mocked(extendSpan).mock.calls.map(([, event]) => event)).toEqual([
      { line: 1, timestamp: "stamp A" },
      { line: 4, timestamp: "stamp B" },
    ]);
  });

  it("leaves the span null when no event carries a stamp", async () => {
    vi.mocked(extendSpan).mockImplementation((span) => span);
    const fs = fakeFs({
      dirs: { "/a": ["s1.jsonl"] },
      files: { "/a/s1.jsonl": "no stamp\n" },
    });
    const [file] = await indexTranscripts(port(fs), ["/a"]);
    expect(file).toMatchObject({ first: null, last: null });
  });

  it("rejects an unreadable directory, as readTranscripts does", async () => {
    const fs = fakeFs({ dirs: {} });
    await expect(indexTranscripts(port(fs), ["/missing"])).rejects.toThrow(
      "ENOENT",
    );
  });
});

describe("transcriptSource", () => {
  it("reads one session through readTranscript, given the file's lines and never its whole text", async () => {
    const session = { id: "s1", events: [], skipped: 0 };
    vi.mocked(readTranscript).mockResolvedValue(session);
    const fake = fakeFs({
      dirs: {},
      files: { "/a/s1.jsonl": '{"type":"user"}\n' },
    });
    const source = transcriptSource(port(fake), {
      id: "s1",
      path: "/a/s1.jsonl",
      chars: 0,
      first: null,
      last: null,
    });
    expect(source.id).toBe("s1");
    expect(await source.read()).toBe(session);
    expect(vi.mocked(readTranscript).mock.calls[0]?.[0]).toBe("s1");
    expect(fake.readLines).toHaveBeenCalledWith("/a/s1.jsonl");
    expect(fake.readFile).not.toHaveBeenCalled();
  });
});
