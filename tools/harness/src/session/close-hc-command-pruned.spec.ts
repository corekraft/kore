import { beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { recordPrunedWorktree } from "./close-hc-command.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";

vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/ledger.jsonl",
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const append = vi.fn();
let deps: FakeDeps;

const PRUNED = {
  path: ".claude/worktrees/issue-2791-record-pruned",
  branch: "issue-2791-record-pruned",
  sha: "a".repeat(40),
};

beforeEach(() => {
  vi.resetAllMocks();
  deps = fakeDeps();
  vi.mocked(mainRoot).mockResolvedValue("/repo");
  vi.mocked(Ledger).mockImplementation(function () {
    return { record: append } as unknown as Ledger;
  });
  append.mockResolvedValue({ ok: true, event: {} });
});

describe("recordPrunedWorktree writes a worktree.pruned event from an hc terminal", () => {
  it("writes the path, branch and sha to the main checkout's ledger with source terminal and the clock's time", async () => {
    expect(await recordPrunedWorktree(deps as unknown as CliDeps, PRUNED)).toBe(
      undefined,
    );

    expect(Ledger).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      deps.ids,
      "/repo/.kore/ledger.jsonl",
    );
    expect(append).toHaveBeenCalledWith({
      source: "terminal",
      kind: "worktree.pruned",
      occurredAt: "2026-01-02T03:04:05.000Z",
      ...PRUNED,
    });
  });

  it("returns the ledger's reason when it refuses the event", async () => {
    append.mockResolvedValue({ ok: false, message: "sha must be a commit" });

    expect(await recordPrunedWorktree(deps as unknown as CliDeps, PRUNED)).toBe(
      "sha must be a commit",
    );
  });

  it("returns the file error when the ledger cannot be written, so the caller keeps the worktree", async () => {
    append.mockRejectedValue(
      Object.assign(new Error("EROFS: read-only file system"), {
        code: "EROFS",
      }),
    );

    expect(await recordPrunedWorktree(deps as unknown as CliDeps, PRUNED)).toBe(
      "EROFS: read-only file system",
    );
  });

  it("says why when the main checkout cannot be found, and writes nothing", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);

    expect(await recordPrunedWorktree(deps as unknown as CliDeps, PRUNED)).toBe(
      "cannot find the main checkout to keep the ledger in",
    );
    expect(append).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not a file error", async () => {
    append.mockRejectedValue(new TypeError("bad"));

    await expect(
      recordPrunedWorktree(deps as unknown as CliDeps, PRUNED),
    ).rejects.toThrow("bad");
  });
});
