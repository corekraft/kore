import { beforeEach, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { branchReviewPorts, sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn, UPSTREAM_RULE: "judge-upstream-gate" };
});
vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn() }));
vi.mock("./review-settled.js", () => ({ settledReads: vi.fn(() => ({})) }));
vi.mock("./review-delta-flag.js", () => ({ reviewDeltaOn: vi.fn() }));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endOnHc: vi.fn(),
  terminalsFor: vi.fn(),
  SessionRegistry: { open: vi.fn() },
}));

const ROOT = "/repo";
const NOW = "2026-11-15T10:00:00.000Z";
const HEAD = "a".repeat(40);

let record: ReturnType<typeof vi.fn<Ledger["record"]>>;
let context: CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  record = vi.fn<Ledger["record"]>().mockResolvedValue({ ok: true } as never);
  vi.mocked(ghReviewIo).mockResolvedValue({} as unknown as ReviewIo);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run: vi.fn() },
      clock: { now: () => new Date(NOW) },
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
});

it("records the rule labels of a PR's findings on its review.run event as a comma list", async () => {
  const ports = await sessionReviewPorts(context);
  await ports.record(42, "posted:abc1234d", 2, [
    "tests-describe-behavior",
    "errors-are-actionable",
  ]);
  expect(record).toHaveBeenCalledExactlyOnceWith({
    source: "claude",
    kind: "review.run",
    occurredAt: NOW,
    number: 42,
    label: "posted:abc1234d",
    stage: "review",
    findings: 2,
    rules: "tests-describe-behavior,errors-are-actionable",
  });
});

it("records no rules field on a PR's review.run event when the verdict gave no findings", async () => {
  const ports = await sessionReviewPorts(context);
  await ports.record(42, "posted:abc1234d", 0, []);
  expect(record.mock.calls[0]?.[0]).not.toHaveProperty("rules");
});

it("records the rule labels of a branch review's findings on its review.run event", async () => {
  const ports = await branchReviewPorts(context, "HEAD", "/repo/writer");
  await ports.record(HEAD, 1, ["tests-describe-behavior"]);
  expect(record).toHaveBeenCalledExactlyOnceWith({
    source: "claude",
    kind: "review.run",
    occurredAt: NOW,
    label: `branch:${HEAD}`,
    stage: "review",
    findings: 1,
    rules: "tests-describe-behavior",
  });
});
