import { beforeEach, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { branchReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn, UPSTREAM_RULE: "judge-upstream-gate" };
});
vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn() }));
vi.mock("./review-delta-flag.js", () => ({ reviewDeltaOn: vi.fn() }));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endOnHc: vi.fn(),
  terminalsFor: vi.fn(),
  SessionRegistry: { open: vi.fn() },
}));

const ROOT = "/repo";
const WORKTREE = "/repo/writer";
const NOW = "2026-11-15T10:00:00.000Z";
const HEAD = "a".repeat(40);

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof vi.fn<Ledger["record"]>>;
let context: CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>();
  record = vi.fn<Ledger["record"]>().mockResolvedValue({ ok: true } as never);
  vi.mocked(ghReviewIo).mockResolvedValue({} as unknown as ReviewIo);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run },
      clock: { now: () => new Date(NOW) },
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
});

const ok = (stdout: string) => ({ stdout, stderr: "", code: 0 });
const ORIGIN_MAIN = [
  "git",
  [
    "rev-parse",
    "--verify",
    "--quiet",
    "--end-of-options",
    "origin/main^{commit}",
  ],
  { cwd: WORKTREE },
] as const;

it("reads the head's diff against origin/main in the requested worktree, without fetching", async () => {
  run
    .mockResolvedValueOnce(ok(`${HEAD}\n`))
    .mockResolvedValueOnce(ok(`${HEAD}\n`))
    .mockResolvedValueOnce(ok("DIFF\n"));
  const ports = await branchReviewPorts(context, "HEAD", WORKTREE);
  expect(await ports.snapshot()).toEqual({ head: HEAD, diff: "DIFF" });
  expect(run.mock.calls).toEqual([
    ORIGIN_MAIN,
    [
      "git",
      ["rev-parse", "--verify", "--end-of-options", "HEAD^{commit}"],
      { cwd: WORKTREE },
    ],
    ["git", ["diff", `origin/main...${HEAD}`, "--"], { cwd: WORKTREE }],
  ]);
  await ports.record(HEAD, 0);
  expect(record).toHaveBeenCalledWith({
    source: "claude",
    kind: "review.run",
    occurredAt: NOW,
    label: `branch:${HEAD}`,
    stage: "review",
    findings: 0,
  });
});

it("leaves files merged only on origin/main out of the reviewed diff when the local main is behind", async () => {
  run
    .mockResolvedValueOnce(ok(`${HEAD}\n`))
    .mockResolvedValueOnce(ok(`${HEAD}\n`))
    .mockResolvedValueOnce(ok("HEAD ONLY\n"));
  const ports = await branchReviewPorts(context, "HEAD", WORKTREE);
  expect(await ports.snapshot()).toEqual({ head: HEAD, diff: "HEAD ONLY" });
  const diffed = run.mock.calls.filter(([, args]) => args[0] === "diff");
  expect(diffed).toEqual([
    ["git", ["diff", `origin/main...${HEAD}`, "--"], { cwd: WORKTREE }],
  ]);
});

it("refuses when origin/main is missing, names git fetch origin main, and reads no diff", async () => {
  run.mockResolvedValueOnce({
    stdout: "",
    stderr: "",
    code: 1,
  });
  const ports = await branchReviewPorts(context, "HEAD", WORKTREE);
  await expect(ports.snapshot()).rejects.toThrow(
    "origin/main is not in this checkout. Run `git fetch origin main`, then rerun `harness review run`.",
  );
  expect(run).toHaveBeenCalledTimes(1);
});
