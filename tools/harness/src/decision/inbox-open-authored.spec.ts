import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readIssue, type ReadWhere } from "./inbox-open.js";

vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("./inbox-recheck.js", () => ({ briefRecheck: vi.fn() }));
vi.mock("./post-brief.js", () => ({ BRIEF_LABEL: "shape:decision" }));

const REPO = "corekraft/kore";
const WHERE = { repo: REPO, cwd: "/repo" };
const COMMENT = { id: 9, login: "junners", body: "approve", at: "2026-12-01" };

function runnerReplying(stdout: string, code = 0) {
  return {
    run: vi.fn(() => Promise.resolve({ code, stdout, stderr: "boom" })),
  } as unknown as Runner & {
    run: ReturnType<typeof vi.fn>;
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readIssue with the authors' read", () => {
  it("reads the title through gh and the comments through the authors' read", async () => {
    const runner = runnerReplying(JSON.stringify({ title: "Ship it" }));
    const authored = vi.fn(() => Promise.resolve([COMMENT]));
    const where: ReadWhere = { ...WHERE, authored };

    await expect(readIssue(runner, where, 7)).resolves.toEqual({
      title: "Ship it",
      comments: [COMMENT],
    });
    expect(authored).toHaveBeenCalledWith(7);
    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "7", "--repo", REPO, "--json", "title"],
      { cwd: "/repo" },
    );
  });

  it("passes on the authors' read's message, so the run refuses with it", async () => {
    const runner = runnerReplying(JSON.stringify({ title: "Ship it" }));
    const where: ReadWhere = {
      ...WHERE,
      authored: () => Promise.resolve("the comments carry no author field"),
    };

    await expect(readIssue(runner, where, 7)).resolves.toBe(
      "the comments carry no author field",
    );
  });

  it("refuses with gh's message when the title cannot be read, and reads no comments", async () => {
    const runner = runnerReplying("", 1);
    const authored = vi.fn(() => Promise.resolve([COMMENT]));

    await expect(readIssue(runner, { ...WHERE, authored }, 7)).resolves.toMatch(
      /gh issue view failed for issue #7/,
    );
    expect(authored).not.toHaveBeenCalled();
  });

  it("refuses, and reads no comments, when gh's title output cannot be read", async () => {
    const runner = runnerReplying("not json");
    const authored = vi.fn(() => Promise.resolve([COMMENT]));

    await expect(readIssue(runner, { ...WHERE, authored }, 7)).resolves.toMatch(
      /cannot read as its title and comments/,
    );
    expect(authored).not.toHaveBeenCalled();
  });

  it("reads the title and the comments in one gh call without an authors' read, as before", async () => {
    const runner = runnerReplying(
      JSON.stringify({ title: "Ship it", comments: [] }),
    );

    await readIssue(runner, WHERE, 7);

    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "7", "--repo", REPO, "--json", "title,comments"],
      { cwd: "/repo" },
    );
  });
});
