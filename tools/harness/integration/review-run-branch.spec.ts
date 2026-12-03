import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/cli/index.js";
import { Ledger } from "../src/ledger/index.js";
import { endOnHc, terminalsFor } from "../src/session/index.js";
import { FakeTerminals } from "../src/terminal/index.js";
import {
  nodeFileSystem,
  type CliDeps,
  type CommandContext,
  type Runner,
} from "../src/runtime/index.js";

vi.mock("../src/cli/review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("../src/cli/review-delta-flag.js", () => ({ reviewDeltaOn: vi.fn() }));
vi.mock("../src/cli/judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal()),
  openJudgeLedger: vi.fn(({ deps }: CommandContext) =>
    Promise.resolve(
      new Ledger(deps.fs, deps.clock, deps.ids, join(deps.cwd, "ledger.jsonl")),
    ),
  ),
}));
vi.mock("../src/session/index.js", async (importOriginal) => ({
  ...(await importOriginal()),
  briefArgs: vi.fn(() => Promise.resolve(["--brief", "BRIEF"])),
  terminalsFor: vi.fn(),
  endOnHc: vi.fn(),
  SessionRegistry: { open: vi.fn() },
}));

const HEAD = "b".repeat(40);
const WORKTREE = "/repo/.claude/worktrees/writer";
const DONE_SUMMARY = "Clean.\nVERDICT: none\nEND VERDICT";

let runner: ReturnType<typeof vi.fn<Runner["run"]>>;
let dir: string;
let stdout: string[];
let stderr: string[];

function reviewerSettlesDone(): void {
  runner.mockImplementation((command, args) => {
    if (command === "git" && args[0] === "rev-parse") {
      return Promise.resolve({ stdout: `${HEAD}\n`, stderr: "", code: 0 });
    }
    if (command === "git") {
      return Promise.resolve({ stdout: "DIFF\n", stderr: "", code: 0 });
    }
    const out = args.includes("wait")
      ? JSON.stringify({
          name: "branch-bbbbbbbbbbbb-reviewer",
          model: "claude-sonnet-5-5",
          outcome: "done",
          summary: DONE_SUMMARY,
          seq: 1,
        })
      : "";
    return Promise.resolve({ stdout: out, stderr: "", code: 0 });
  });
}

function reviewWorktree(): Promise<number> {
  const deps: CliDeps = {
    runner: { run: runner },
    clock: {
      now: () => new Date("2026-01-02T03:04:05.000Z"),
      sleep: () => Promise.resolve(),
    },
    fs: nodeFileSystem,
    root: () => Promise.resolve("/repo"),
    ids: { next: () => "id-1" },
    env: {},
    cwd: dir,
    stdin: () => Promise.resolve(""),
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
  };
  return run(["review", "run", "--worktree", WORKTREE, "--json"], deps);
}

function ledgerEvents(): unknown[] {
  return readFileSync(join(dir, "ledger.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));
}

beforeEach(() => {
  vi.resetAllMocks();
  runner = vi.fn<Runner["run"]>();
  dir = mkdtempSync(join(tmpdir(), "review-run-branch-"));
  stdout = [];
  stderr = [];
  vi.mocked(terminalsFor).mockReturnValue(new FakeTerminals());
  vi.mocked(endOnHc).mockResolvedValue("ended");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("a branch review settles on the reviewer's report wherever it was written", () => {
  it("settles a reviewer that reports done in its worktree with its verdict, not blocked, and records review.run for the branch", async () => {
    reviewerSettlesDone();

    expect(await reviewWorktree()).toBe(0);

    expect(stderr.join("")).toBe("");
    expect(JSON.parse(stdout.join(""))).toEqual({
      head: HEAD,
      verdict: "none",
      findings: [],
    });
    expect(ledgerEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "review.run",
          label: `branch:${HEAD}`,
          findings: 0,
        }),
      ]),
    );
  });

  it("spawns and waits the reviewer in the worktree it reviews, so its report is read where it was written", async () => {
    reviewerSettlesDone();

    await reviewWorktree();

    const sessionCalls = runner.mock.calls.filter(([, args]) =>
      args.includes("session"),
    );
    expect(sessionCalls.length).toBeGreaterThanOrEqual(2);
    for (const [, , options] of sessionCalls) {
      expect(options).toEqual({ cwd: WORKTREE });
    }
  });
});
