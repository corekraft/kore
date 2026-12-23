import { mkdtemp, rm } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Holding, HoldingBuild, HoldingError } from "../holding/index.js";
import { fakeContext } from "./command-support.js";
import { holdingCommands } from "./holding-commands.js";

vi.mock("node:fs/promises", () => ({ mkdtemp: vi.fn(), rm: vi.fn() }));
vi.mock("../holding/index.js", () => ({
  Holding: vi.fn(),
  HoldingBuild: vi.fn(),
  HoldingError: class extends Error {},
}));

const COMMIT = "c".repeat(40);
const checked = { commit: COMMIT, ticket: 7, base: "a".repeat(40) };
const built = {
  commit: "2".repeat(40),
  branch: "holding/ticket-7",
  worktree: "/repo/.claude/worktrees/holding-ticket-7",
};
const check = vi.fn();
const diff = vi.fn();
const commit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(Holding).mockImplementation(function () {
    return { check } as unknown as Holding;
  });
  vi.mocked(HoldingBuild).mockImplementation(function () {
    return { diff, commit } as unknown as HoldingBuild;
  });
  vi.mocked(mkdtemp).mockResolvedValue("/tmp/holding-index-1");
  check.mockResolvedValue(checked);
  diff.mockResolvedValue("the diff\n");
  commit.mockResolvedValue(built);
});

function setup({
  operand = COMMIT,
  build = false,
  json = false,
  issue = { stdout: "Add the work routes\n", stderr: "", code: 0 },
}: {
  operand?: string;
  build?: boolean;
  json?: boolean;
  issue?: { stdout: string; stderr: string; code: number };
} = {}) {
  const made = fakeContext({
    operand,
    json,
    options: build ? { commit: true } : {},
  });
  const run = vi.fn((command: string) =>
    Promise.resolve(
      command === "gh"
        ? issue
        : { stdout: "/repo/.git\n", stderr: "", code: 0 },
    ),
  );
  made.deps.runner = { run };
  return { ...made, run };
}

const apply = holdingCommands["apply"]!;

describe("harness holding apply", () => {
  it("gives the diff and makes no commit", async () => {
    const made = setup();

    expect(await apply.run(made.context)).toBe(0);
    expect(check).toHaveBeenCalledWith(COMMIT);
    expect(made.out()).toBe(
      `the diff\nNo commit was made. Read the diff, then run \`harness holding apply ${COMMIT} --commit\`.\n`,
    );
    expect(commit).not.toHaveBeenCalled();
  });

  it("builds the commit with the title of the ticket in a worktree of the main checkout", async () => {
    const made = setup({ build: true });

    expect(await apply.run(made.context)).toBe(0);
    expect(commit).toHaveBeenCalledWith(
      checked,
      "Add the work routes",
      built.worktree,
    );
    expect(made.run).toHaveBeenCalledWith(
      "gh",
      "issue view 7 --repo corekraft/kore --json title --jq .title".split(" "),
      { cwd: "/repo" },
    );
    expect(made.out()).toBe(
      `Commit ${built.commit} is on the branch holding/ticket-7 in ${built.worktree}, built on ${checked.base}, with main merged.\n`,
    );
  });

  it("exits 1 and names the worktree when main did not merge", async () => {
    commit.mockResolvedValue({ ...built, mergeProblem: "CONFLICT in a" });
    const made = setup({ build: true });

    expect(await apply.run(made.context)).toBe(1);
    expect(made.out()).toContain(
      `main did not merge: CONFLICT in a\nResolve it and commit it in ${built.worktree}.`,
    );
  });

  it.each([false, true])(
    "prints one JSON object with --json, with --commit %s",
    async (build) => {
      const made = setup({ build, json: true });

      await apply.run(made.context);

      expect(JSON.parse(made.out())).toMatchObject({
        holdingCommit: COMMIT,
        ticket: 7,
        ...(build ? { branch: built.branch } : { diff: "the diff\n" }),
      });
    },
  );
});

describe("harness holding apply: what stops it", () => {
  it("asks for the holding commit when none is named", async () => {
    const made = setup({ operand: "" });

    expect(await apply.run(made.context)).toBe(2);
    expect(made.err()).toContain("Name the holding commit");
    expect(check).not.toHaveBeenCalled();
  });

  it("prints a refusal of the holding commit and exits 1", async () => {
    check.mockRejectedValue(new HoldingError("The branch moved."));
    const made = setup({ build: true, json: true });

    expect(await apply.run(made.context)).toBe(1);
    expect(made.err()).toBe(
      '{"error":"The branch moved."}\nThe branch moved.\n',
    );
    expect(commit).not.toHaveBeenCalled();
  });

  it("builds nothing when the ticket cannot be read", async () => {
    const issue = { stdout: "", stderr: "not found\n", code: 1 };
    const made = setup({ build: true, issue });

    expect(await apply.run(made.context)).toBe(1);
    expect(made.err()).toContain(
      "`gh issue view 7` failed: not found. Check that 7 is an issue of corekraft/kore, then run this again.",
    );
    expect(commit).not.toHaveBeenCalled();
  });

  it("gives each run its own index directory and removes it, also after a failure", async () => {
    diff.mockRejectedValue(new HoldingError("read-tree failed."));

    await apply.run(setup().context);

    expect(vi.mocked(HoldingBuild).mock.calls[0]?.[3]).toBe(
      "/tmp/holding-index-1/index",
    );
    expect(rm).toHaveBeenCalledWith("/tmp/holding-index-1", {
      recursive: true,
      force: true,
    });
  });

  it("does not hide an error that it did not expect", async () => {
    check.mockRejectedValue(new TypeError("bug"));

    await expect(apply.run(setup().context)).rejects.toThrow("bug");
  });
});
