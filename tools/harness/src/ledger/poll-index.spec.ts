import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  passStableRead,
  withCode,
} from "./ledger-support.js";
import { generationOf } from "./archive-store.js";
import { parseStoredLine } from "./stored-line.js";
import { PollIndexer, pollIndexOf } from "./poll-index.js";

vi.mock("./archive-store.js");
vi.mock("./stored-line.js");

const line = (fields: Record<string, unknown>) =>
  `${JSON.stringify({
    occurredAt: "2026-01-01T00:00:00Z",
    source: "github",
    ...fields,
  })}\n`;

const opened = (n: number, occurredAt = "2026-01-01T00:00:00Z") =>
  line({ id: `github:issue.opened:${n}`, kind: "issue.opened", occurredAt });

const bytes = (text: string) => Buffer.byteLength(text);

function setup(initial: string, generation = "") {
  const fs = fakeFileSystem();
  const state = { text: initial, generation, gone: false };
  vi.mocked(generationOf).mockImplementation(() =>
    Promise.resolve(state.generation),
  );
  fs.readFrom.mockImplementation((_path, offset) =>
    state.gone
      ? Promise.reject(withCode("ENOENT"))
      : Promise.resolve(
          Buffer.from(state.text, "utf8").subarray(offset).toString("utf8"),
        ),
  );
  return { fs, state, indexer: new PollIndexer(fs, PATH) };
}

beforeEach(() => {
  vi.mocked(parseStoredLine).mockImplementation((text) => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  });
  passStableRead();
});

describe("PollIndexer reads the ledger once and then only what was added", () => {
  it("reads the whole ledger on the first refresh", async () => {
    const { fs, indexer } = setup(opened(1));

    await indexer.refresh();

    expect(fs.readFrom).toHaveBeenCalledWith(PATH, 0);
    expect(fs.readLines).not.toHaveBeenCalled();
  });

  it("reads from the last newline it consumed on the next refresh, and takes in only the new events", async () => {
    const first = opened(1);
    const { fs, state, indexer } = setup(first);
    await indexer.refresh();

    state.text += opened(2);
    const index = await indexer.refresh();

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, bytes(first) - 1);
    expect([...index.githubIds]).toEqual([
      "github:issue.opened:1",
      "github:issue.opened:2",
    ]);
  });

  it("counts bytes, not characters, when a line holds non-ASCII text", async () => {
    const first = line({
      id: "github:issue.labelled:1",
      kind: "issue.labelled",
      label: "café ☕",
    });
    const { fs, state, indexer } = setup(first);
    await indexer.refresh();

    state.text += opened(2);
    await indexer.refresh();

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, bytes(first) - 1);
  });

  it("leaves an unfinished last line unread until its newline arrives", async () => {
    const whole = opened(2);
    const { fs, state, indexer } = setup(opened(1) + whole.slice(0, 30));

    const partial = [...(await indexer.refresh()).githubIds];
    state.text = opened(1) + whole;
    const complete = await indexer.refresh();

    expect(partial).toEqual(["github:issue.opened:1"]);
    expect([...complete.githubIds]).toEqual([
      "github:issue.opened:1",
      "github:issue.opened:2",
    ]);
    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, bytes(opened(1)) - 1);
  });
});

describe("PollIndexer on a ledger that was replaced under it", () => {
  it("reads the whole ledger again when an archive or restore changed its generation", async () => {
    const { fs, state, indexer } = setup(opened(1) + opened(2), "g1");
    await indexer.refresh();

    state.text = opened(2);
    state.generation = "g2";
    const index = await indexer.refresh();

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, 0);
    expect([...index.githubIds]).toEqual(["github:issue.opened:2"]);
  });

  it("reads the whole ledger again when the file is shorter than what it already read", async () => {
    const { fs, state, indexer } = setup(opened(1) + opened(2));
    await indexer.refresh();

    state.text = opened(3);
    const index = await indexer.refresh();

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, 0);
    expect([...index.githubIds]).toEqual(["github:issue.opened:3"]);
  });

  it("reads the whole ledger again when the file came back after it vanished", async () => {
    const { state, indexer } = setup(opened(1));
    await indexer.refresh();

    state.gone = true;
    expect((await indexer.refresh()).githubIds.size).toBe(0);
    state.gone = false;
    state.text = opened(4);
    const index = await indexer.refresh();

    expect([...index.githubIds]).toEqual(["github:issue.opened:4"]);
  });
});

describe("PollIndexer on a missing or unreadable ledger", () => {
  it("holds an empty index when the ledger file does not exist", async () => {
    const { fs, indexer } = setup("");
    fs.readFrom.mockRejectedValue(withCode("ENOENT"));

    const index = await indexer.refresh();

    expect(index.githubIds.size).toBe(0);
    expect(index.latestGithub).toEqual([]);
    expect(index.decided).toEqual([]);
  });

  it("passes on any other read error, so a poll never runs on a guess", async () => {
    const { fs, indexer } = setup("");
    fs.readFrom.mockRejectedValue(withCode("EACCES"));

    await expect(indexer.refresh()).rejects.toMatchObject({ code: "EACCES" });
  });
});

describe("PollIndexer keeps what the pollers ask of the ledger", () => {
  it("keeps the ids of github events only", async () => {
    const { indexer } = setup(
      opened(1) +
        line({ id: "t-1", source: "terminal", kind: "tool.start" }) +
        "not json\n",
    );

    const index = await indexer.refresh();

    expect([...index.githubIds]).toEqual(["github:issue.opened:1"]);
  });

  it("keeps the newest time of each github kind", async () => {
    const { indexer } = setup(
      opened(1, "2026-01-05T00:00:00Z") +
        opened(2, "2026-01-03T00:00:00Z") +
        line({
          id: "github:ci.main:9",
          kind: "ci.main",
          occurredAt: "2026-01-04T00:00:00Z",
        }),
    );

    const index = await indexer.refresh();

    expect(index.latestGithub).toEqual(
      expect.arrayContaining([
        { kind: "issue.opened", occurredAt: "2026-01-05T00:00:00Z" },
        { kind: "ci.main", occurredAt: "2026-01-04T00:00:00Z" },
      ]),
    );
    expect(index.latestGithub).toHaveLength(2);
  });

  it("keeps the issue of each decision made, and of each decision defaulted for real", async () => {
    const { indexer } = setup(
      line({ id: "d-1", source: "claude", kind: "decision.made", number: 7 }) +
        line({
          id: "d-2",
          source: "claude",
          kind: "decision.defaulted",
          number: 8,
          wouldDefault: false,
        }) +
        line({
          id: "d-3",
          source: "claude",
          kind: "decision.defaulted",
          number: 9,
          wouldDefault: true,
        }),
    );

    const index = await indexer.refresh();

    expect(index.decided.map((e) => e.number).sort((a, b) => a - b)).toEqual([
      7, 8,
    ]);
  });

  it("does not parse a line that is neither a github event nor a decision", async () => {
    const { indexer } = setup(
      line({ id: "t-1", source: "claude", kind: "tool.start" }) + opened(1),
    );

    await indexer.refresh();

    expect(parseStoredLine).toHaveBeenCalledTimes(1);
  });
});

describe("pollIndexOf keeps one index for each ledger", () => {
  it("reads only the new bytes when the same ledger is asked again", async () => {
    const first = opened(1);
    const { fs, state } = setup(first);
    const ledger = { path: PATH };
    await pollIndexOf(ledger, fs, fakeClock());

    state.text += opened(2);
    const index = await pollIndexOf(ledger, fs, fakeClock());

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, bytes(first) - 1);
    expect(index.githubIds.size).toBe(2);
  });

  it("reads from the start for a ledger it has not seen", async () => {
    const { fs } = setup(opened(1));
    await pollIndexOf({ path: PATH }, fs, fakeClock());

    await pollIndexOf({ path: PATH }, fs, fakeClock());

    expect(fs.readFrom).toHaveBeenLastCalledWith(PATH, 0);
  });
});
