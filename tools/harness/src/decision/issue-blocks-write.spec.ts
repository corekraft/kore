import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { blockMismatch, spliceBlocks } from "./issue-blocks.js";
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
