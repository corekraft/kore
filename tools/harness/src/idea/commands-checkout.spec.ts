import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIELDS,
  URL,
  context,
  create,
  list,
  prepareCommands,
  show,
  sync,
} from "./commands-support.js";
import type { FakeDeps, FakeRepository } from "./idea-support.js";
import { recordFixture } from "./idea-support.js";
import { foreignCheckout } from "../runtime/index.js";
import { attachGuard } from "./guard.js";
import { harnessHypothesis } from "./record.js";
import { syncIssue } from "./sync.js";
import { attachTier, tierFromFlags } from "./tier.js";

vi.mock("../flow/index.js", () => ({ flowMetricNames: vi.fn(() => []) }));
vi.mock("./repository.js");
vi.mock("./sync.js");
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  foreignCheckout: vi.fn(),
}));
vi.mock("./tier.js", () => ({ attachTier: vi.fn(), tierFromFlags: vi.fn() }));
vi.mock("./guard.js", () => ({ attachGuard: vi.fn() }));
vi.mock("./record.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./record.js")>()),
  harnessHypothesis: vi.fn(),
  scalar: vi.fn(),
}));

const WORKTREE = "/repo/.claude/worktrees/issue-4355-writer";

let deps: FakeDeps;
let repo: FakeRepository;

beforeEach(() => {
  ({ deps, repo } = prepareCommands());
  deps.cwd = WORKTREE;
  vi.mocked(foreignCheckout).mockResolvedValue(undefined);
  vi.mocked(harnessHypothesis).mockReturnValue(undefined);
  vi.mocked(tierFromFlags).mockReturnValue(undefined);
  vi.mocked(attachTier).mockImplementation((harness) => harness);
  vi.mocked(attachGuard).mockImplementation((harness) => harness);
});

function refusedFrom(command: string): string {
  return (
    `harness ${command} would write into /repo, another checkout of this repository, ` +
    `from the worktree ${WORKTREE}. Run \`node skills/bin/harness.mjs ${command}\` ` +
    `from ${WORKTREE}, which runs that worktree's own bundle (build it with ` +
    "`mise run harness-build` if it is missing), and leave CLAUDE_PROJECT_DIR " +
    `unset or set to ${WORKTREE}.\n`
  );
}

describe("harness idea new: the checkout a write lands in", () => {
  it("refuses from a worktree whose root is the main checkout, naming the worktree's bundle, and writes nothing", async () => {
    vi.mocked(foreignCheckout).mockResolvedValue({
      worktree: WORKTREE,
      checkout: "/repo",
    });
    expect(await create.run(context(deps, FIELDS))).toBe(1);
    expect(deps.stderr.mock.calls).toEqual([[refusedFrom("idea new")]]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("asks whether the write lands in another checkout, from the worktree into the root", async () => {
    vi.mocked(foreignCheckout).mockResolvedValue(undefined);
    repo.create.mockResolvedValue({ created: true, record: recordFixture() });
    await create.run(context(deps, FIELDS));
    expect(vi.mocked(foreignCheckout).mock.calls).toEqual([
      [deps, WORKTREE, "/repo"],
    ]);
  });

  it("creates the idea when the write lands in the checkout it runs from", async () => {
    repo.create.mockResolvedValue({ created: true, record: recordFixture() });
    expect(await create.run(context(deps, FIELDS))).toBe(0);
    expect(repo.create).toHaveBeenCalledOnce();
  });
});

describe("harness idea sync: the checkout a write lands in", () => {
  it("refuses from a worktree whose root is the main checkout, before it opens the issue or records a link", async () => {
    vi.mocked(foreignCheckout).mockResolvedValue({
      worktree: WORKTREE,
      checkout: "/repo",
    });
    repo.get.mockResolvedValue(recordFixture());
    expect(await sync.run(context(deps, { idea: "1" }))).toBe(1);
    expect(deps.stderr.mock.calls).toEqual([[refusedFrom("idea sync")]]);
    expect(syncIssue).not.toHaveBeenCalled();
    expect(repo.recordIssue).not.toHaveBeenCalled();
  });

  it("mirrors the idea when the write lands in the checkout it runs from", async () => {
    repo.get.mockResolvedValue(recordFixture());
    repo.source.mockResolvedValue("SOURCE");
    vi.mocked(syncIssue).mockResolvedValue({ action: "created", issue: URL });
    expect(await sync.run(context(deps, { idea: "1" }))).toBe(0);
    expect(syncIssue).toHaveBeenCalledOnce();
  });
});

describe("harness idea list and show: reads never check the checkout", () => {
  it("does not look for a foreign checkout when it lists the ideas", async () => {
    repo.list.mockResolvedValue([]);
    await list.run(context(deps, {}));
    expect(foreignCheckout).not.toHaveBeenCalled();
  });

  it("does not look for a foreign checkout when it shows one idea", async () => {
    repo.get.mockResolvedValue(recordFixture());
    await show.run(context(deps, { idea: "1" }));
    expect(foreignCheckout).not.toHaveBeenCalled();
  });
});
