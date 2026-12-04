import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  spliceBlocks,
  blockMismatch,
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
const VIEW = [
  "issue",
  "view",
  "1923",
  "--repo",
  "corekraft/kore",
  "--json",
  "body",
];
const OK: RunResult = { stdout: "", stderr: "", code: 0 };
const OUTSIDE = "o".repeat(65_000);

function viewed(body: string): RunResult {
  return { stdout: JSON.stringify({ body }), stderr: "", code: 0 };
}

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

const LADDER: IssueBlock[] = [
  {
    name: "two-way-digest",
    content: "D".repeat(300),
    shorter: ["d".repeat(200), "e".repeat(100)],
  },
  {
    name: "decision-inbox",
    content: "I".repeat(500),
    shorter: ["i".repeat(300), "j".repeat(100)],
  },
];

function joinedWith(
  body: string,
  blocks: readonly { readonly content: string }[],
): { body: string } {
  return { body: body + blocks.map((block) => block.content).join("") };
}

function writtenBody(): string | undefined {
  const edit = run.mock.calls.find(([, args]) => args[1] === "edit");
  return edit?.[2]?.input;
}

beforeEach(() => {
  run.mockReset();
  vi.mocked(spliceBlocks).mockReset();
  vi.mocked(blockMismatch).mockReset();
  vi.mocked(blockMismatch).mockReturnValue(undefined);
});

describe("writeIssueBlocks shortens the first block's texts before a later block's rows", () => {
  it("shortens the digest to its shortest text before it shortens the inbox, then writes the first inbox text that fits", async () => {
    run
      .mockResolvedValueOnce(viewed(OUTSIDE))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks).mockImplementation(joinedWith);

    const result = await writeIssueBlocks(runner, TARGET, LADDER);

    expect(result).toEqual({ ok: true, body: "after" });
    expect(writtenBody()).toBe(OUTSIDE + "e".repeat(100) + "i".repeat(300));
  });

  it("leaves the inbox whole when the digest alone can be shortened enough", async () => {
    run
      .mockResolvedValueOnce(viewed("o".repeat(64_900)))
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(viewed("after"));
    vi.mocked(spliceBlocks).mockImplementation(joinedWith);

    await writeIssueBlocks(runner, TARGET, LADDER);

    expect(writtenBody()).toBe(
      "o".repeat(64_900) + "e".repeat(100) + "I".repeat(500),
    );
  });

  it("refuses naming the size of the text it does not write, with nothing written, when even the shortest texts leave the body over", async () => {
    run.mockResolvedValueOnce(viewed(OUTSIDE));
    vi.mocked(spliceBlocks).mockImplementation((body, blocks) =>
      joinedWith(
        body,
        blocks.map((block) => ({ content: block.content.repeat(40) })),
      ),
    );

    const result = await writeIssueBlocks(runner, TARGET, LADDER);

    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain(
      "The text this command does not write takes 65000 characters",
    );
    expect("error" in result && result.error).toContain("nothing was written");
    expect(run.mock.calls.map(([, args]) => args)).toEqual([VIEW]);
  });
});
