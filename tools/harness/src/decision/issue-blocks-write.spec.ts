import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  blockMismatch,
  spliceBlocks,
  type IssueBlock,
} from "./issue-blocks.js";
import { writeIssueBlocks, type BlockTarget } from "./issue-blocks-write.js";

vi.mock("./issue-blocks.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./issue-blocks.js")>()),
  spliceBlocks: vi.fn(),
  blockMismatch: vi.fn(),
}));

const TARGET: BlockTarget = {
  repo: "corekraft/kore",
  issue: 1923,
  cwd: "/repo",
};
const BLOCKS = [{ name: "lanes-status", content: "new" }];
const VIEW = [
  "issue",
  "view",
  "1923",
  "--repo",
  "corekraft/kore",
  "--json",
  "body",
];
const EDIT = [
  "issue",
  "edit",
  "1923",
  "--repo",
  "corekraft/kore",
  "--body-file",
  "-",
];
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

function viewed(body: string): RunResult {
  return { stdout: JSON.stringify({ body }), stderr: "", code: 0 };
}

function failed(stderr: string): RunResult {
  return { stdout: "", stderr, code: 1 };
}

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

beforeEach(() => {
  run.mockReset();
  vi.mocked(spliceBlocks).mockReset();
  vi.mocked(blockMismatch).mockReset();
});

describe("writeIssueBlocks refuses before it writes", () => {
  it("refuses a body with no marker, naming the lines to add, and makes no edit call", async () => {
    run.mockResolvedValueOnce(viewed("no markers here"));
    vi.mocked(spliceBlocks).mockReturnValueOnce({
      error: "Add the markers, then rerun. Nothing was written.",
    });

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result).toEqual({
      ok: false,
      error: "Add the markers, then rerun. Nothing was written.",
    });
    expect(run.mock.calls.map(([, args]) => args)).toEqual([VIEW]);
  });

  it("refuses a body over GitHub's limit, naming its size, and makes no edit call", async () => {
    run.mockResolvedValueOnce(viewed("x"));
    vi.mocked(spliceBlocks).mockReturnValueOnce({ body: "y".repeat(65_537) });

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("65537 characters");
    expect("error" in result && result.error).toContain("nothing was written");
    expect(run.mock.calls.map(([, args]) => args)).toEqual([VIEW]);
  });

  it("makes no gh call at all when given no block", async () => {
    const result = await writeIssueBlocks(runner, TARGET, []);

    expect(result.ok).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("writeIssueBlocks writes, reads back, and checks", () => {
  it("writes the spliced body on stdin and returns the body it read back when the check passes", async () => {
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks).mockReturnValueOnce({ body: "spliced" });
    vi.mocked(blockMismatch).mockReturnValueOnce(undefined);

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result).toEqual({ ok: true, body: "after" });
    expect(spliceBlocks).toHaveBeenCalledWith("before", BLOCKS);
    expect(blockMismatch).toHaveBeenCalledWith("before", "after", BLOCKS);
    expect(run).toHaveBeenNthCalledWith(1, "gh", VIEW, { cwd: "/repo" });
    expect(run).toHaveBeenNthCalledWith(2, "gh", EDIT, {
      cwd: "/repo",
      input: "spliced",
    });
    expect(run).toHaveBeenNthCalledWith(3, "gh", VIEW, { cwd: "/repo" });
  });

  it("retries once when the body reads back changed, and succeeds on the retry", async () => {
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("raced"))
      .mockResolvedValueOnce(viewed("raced"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks).mockReturnValue({ body: "spliced" });
    vi.mocked(blockMismatch)
      .mockReturnValueOnce(
        'the block "lanes-status" did not hold the new content when it was read back',
      )
      .mockReturnValueOnce(undefined);

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result).toEqual({ ok: true, body: "after" });
    expect(
      run.mock.calls.filter(([, args]) => args[1] === "edit"),
    ).toHaveLength(2);
  });

  it("fails naming the cause once the retry also reads back changed, after exactly one retry", async () => {
    const cause =
      'the marked block "coordinator" changed when the body was read back';
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("raced"))
      .mockResolvedValueOnce(viewed("raced"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("raced again"));
    vi.mocked(spliceBlocks).mockReturnValue({ body: "spliced" });
    vi.mocked(blockMismatch).mockReturnValue(cause);

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain(cause);
    expect(
      run.mock.calls.filter(([, args]) => args[1] === "edit"),
    ).toHaveLength(2);
    expect(
      run.mock.calls.filter(([, args]) => args[1] === "view"),
    ).toHaveLength(4);
  });
});

describe("writeIssueBlocks reports gh failures", () => {
  it("names gh's stderr when the body cannot be read, and writes nothing", async () => {
    run.mockResolvedValueOnce(failed("HTTP 404: Not Found"));

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("HTTP 404: Not Found");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("names gh's stderr when the edit fails, and does not read back", async () => {
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(failed("permission denied"));
    vi.mocked(spliceBlocks).mockReturnValueOnce({ body: "spliced" });

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("permission denied");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("refuses unreadable output from gh", async () => {
    run.mockResolvedValueOnce({ stdout: "not json", stderr: "", code: 0 });

    const result = await writeIssueBlocks(runner, TARGET, BLOCKS);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("unreadable");
  });
});

const SHORTENED: IssueBlock[] = [
  { name: "decision-inbox", content: "INBOX" },
  {
    name: "two-way-digest",
    content: "FULL DIGEST",
    shorter: ["SHORTER DIGEST", "SHORTEST DIGEST"],
  },
];

describe("writeIssueBlocks shortens a block to its first shorter text that lets the body fit", () => {
  it("writes the first shorter text when the full body is over the limit, and checks the body it wrote", async () => {
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks)
      .mockReturnValueOnce({ body: "y".repeat(65_537) })
      .mockReturnValueOnce({ body: "fits" });
    vi.mocked(blockMismatch).mockReturnValueOnce(undefined);

    const result = await writeIssueBlocks(runner, TARGET, SHORTENED);

    expect(result).toEqual({ ok: true, body: "after" });
    expect(spliceBlocks).toHaveBeenNthCalledWith(1, "before", SHORTENED);
    expect(spliceBlocks).toHaveBeenNthCalledWith(2, "before", [
      { name: "decision-inbox", content: "INBOX" },
      { name: "two-way-digest", content: "SHORTER DIGEST" },
    ]);
    expect(run).toHaveBeenNthCalledWith(2, "gh", EDIT, {
      cwd: "/repo",
      input: "fits",
    });
    expect(blockMismatch).toHaveBeenCalledWith("before", "after", [
      { name: "decision-inbox", content: "INBOX" },
      { name: "two-way-digest", content: "SHORTER DIGEST" },
    ]);
  });

  it("keeps the full text, and splices once, when the full body already fits", async () => {
    run
      .mockResolvedValueOnce(viewed("before"))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks).mockReturnValueOnce({ body: "fits" });
    vi.mocked(blockMismatch).mockReturnValueOnce(undefined);

    const result = await writeIssueBlocks(runner, TARGET, SHORTENED);

    expect(result).toEqual({ ok: true, body: "after" });
    expect(spliceBlocks).toHaveBeenCalledTimes(1);
    expect(spliceBlocks).toHaveBeenCalledWith("before", SHORTENED);
    expect(blockMismatch).toHaveBeenCalledWith("before", "after", SHORTENED);
  });
});

describe("writeIssueBlocks keeps the inbox whole when the digest is shortened", () => {
  it("writes a body under the limit with every inbox row intact when the digest is 100000 characters", async () => {
    const rows = ["- #2300 first decision", "- #2301 second decision"];
    const digest = "d".repeat(100_000);
    const inbox = rows.join("\n");
    vi.mocked(spliceBlocks).mockImplementation((body, blocks) => ({
      body: [
        body,
        ...blocks.map((block) => `${block.name}:\n${block.content}`),
      ].join("\n"),
    }));
    vi.mocked(blockMismatch).mockReturnValue(undefined);
    run.mockImplementation(async (_command, args) =>
      args[1] === "edit" ? OK : viewed("before"),
    );

    const result = await writeIssueBlocks(runner, TARGET, [
      { name: "decision-inbox", content: inbox },
      {
        name: "two-way-digest",
        content: digest,
        shorter: ["short digest", "shorter digest"],
      },
    ]);

    const edit = run.mock.calls.find(([, args]) => args[1] === "edit");
    const written = edit?.[2]?.input ?? "";
    expect(result.ok).toBe(true);
    expect(written.length).toBeLessThan(65_536);
    expect(written).toContain(rows[0]);
    expect(written).toContain(rows[1]);
    expect(written).toContain("two-way-digest:\nshort digest");
    expect(written).not.toContain("d".repeat(100));
  });

  it("refuses naming the size with nothing written when even the shortest text leaves the body over the limit", async () => {
    run.mockResolvedValueOnce(viewed("before"));
    vi.mocked(spliceBlocks).mockReturnValue({ body: "y".repeat(65_537) });

    const result = await writeIssueBlocks(runner, TARGET, SHORTENED);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("65537 characters");
    expect("error" in result && result.error).toContain("nothing was written");
    expect("error" in result && result.error).not.toContain("truncated");
    expect(spliceBlocks).toHaveBeenCalledTimes(3);
    expect(run.mock.calls.map(([, args]) => args)).toEqual([VIEW]);
  });
});
