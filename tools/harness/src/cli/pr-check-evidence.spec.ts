import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorCheck,
  type AuditFinding,
  type AuthorCheck,
  type Report,
} from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  checkedPrecheck,
  failed,
  openJudgeLedger,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { mockAudits } from "./pr-check-mocks.js";
import { prCheckCommand, prCheckRun } from "./pr-check-command.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class JudgeFault extends Error {},
  authorCheck: vi.fn<(report: unknown) => AuthorCheck>(),
}));
vi.mock("./pr-check-mocks.js");
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn<(...args: unknown[]) => Promise<Report>>(),
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<unknown>>(),
  prNumber: (operand: string | undefined) => Number(operand),
  recordTracked: vi.fn<(...args: unknown[]) => Promise<void>>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
  reviewersOf:
    vi.fn<(context: CommandContext, repo: string) => Promise<string[]>>(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const MISSING: AuditFinding = {
  item: "evidence-missing",
  file: "kore/evidence status",
  detail: `no kore/evidence status on head ${HEAD.slice(0, 12)} or on an earlier commit of PR #12`,
  fix: "run harness pr evidence 12 --run '<command>' to write the Evidence section and post the kore/evidence status on the head",
};
const LINE = `audit: evidence-missing kore/evidence status: ${MISSING.detail}; fix: ${MISSING.fix}; reported, not sent back\n`;
const READY: AuthorCheck = { pr: 12, ok: true, failures: [], pending: [] };

const report = (evidence: AuditFinding[] | undefined): Report => ({
  pr: 12,
  ok: false,
  reviewers: [],
  pattern: undefined,
  idea: undefined,
  declaration: { ok: true },
  ...(evidence === undefined ? {} : { evidence }),
});

function arrange(view: AuthorCheck, evidence: AuditFinding[], json = false) {
  const stdout = vi.fn<(text: string) => void>();
  const record = vi.fn<(event: unknown) => Promise<unknown>>();
  record.mockResolvedValue({ ok: true });
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(report(evidence));
  vi.mocked(authorCheck).mockReturnValue(view);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  vi.mocked(failed).mockReturnValue(1);
  const context = {
    operand: "12",
    options: {},
    json,
    deps: {
      root: () => Promise.resolve("/repo"),
      clock: { now: () => new Date("2026-11-29T10:00:00.000Z") },
      runner: {},
      stdout,
      stderr: vi.fn<(text: string) => void>(),
    },
  } as unknown as CommandContext;
  return { context, stdout };
}

beforeEach(() => {
  vi.mocked(mockAudits).mockResolvedValue([]);
  vi.clearAllMocks();
});

describe("harness pr check prints a missing or stale evidence warning as an audit, beside its verdict", () => {
  it("prints the warning beside ready for the judge, and exits 0", async () => {
    const f = arrange(READY, [MISSING]);
    expect(await prCheckRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith(
      `PR #12: ready for the judge\n${LINE}`,
    );
  });

  it("prints nothing about evidence when the head's status and digest match the body", async () => {
    const f = arrange(READY, []);
    expect(await prCheckRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith("PR #12: ready for the judge\n");
  });

  it("prints the warning beside a failure the writer owns, and still exits 1 for that failure", async () => {
    const failing: AuthorCheck = {
      pr: 12,
      ok: false,
      failures: [
        { category: "failed-check", item: "scan", detail: "scan: failure" },
      ],
      pending: [],
    };
    const f = arrange(failing, [MISSING]);
    expect(await prCheckRun(f.context)).toBe(1);
    expect(f.stdout).toHaveBeenCalledWith(
      expect.stringContaining(`  failed-check: scan (scan: failure)\n${LINE}`),
    );
  });

  it("names a stale finding with its own item, and never changes the exit code", async () => {
    const stale: AuditFinding = {
      item: "evidence-stale",
      file: "PR body",
      detail:
        "the kore/evidence digest does not match the Evidence section in the body",
      fix: "run harness pr evidence 12 --run '<command>' to rewrite the Evidence section",
    };
    const f = arrange({ ...READY, pending: ["ci"] }, [stale]);
    expect(await prCheckRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `audit: evidence-stale PR body: ${stale.detail}; fix: ${stale.fix}; reported, not sent back\n`,
      ),
    );
  });

  it("adds the warning to the JSON object's audits, leaving the object as it was when there is none", async () => {
    const withAudit = arrange(READY, [MISSING], true);
    await prCheckRun(withAudit.context);
    expect(withAudit.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ ...READY, audits: [MISSING] })}\n`,
    );
    const without = arrange(READY, [], true);
    await prCheckRun(without.context);
    expect(without.stdout).toHaveBeenCalledWith(`${JSON.stringify(READY)}\n`);
  });
});

describe("harness pr check takes the evidence warnings from the judge's report", () => {
  it("reads the report the judge reads, and nothing more for the evidence", async () => {
    const f = arrange(READY, [MISSING]);
    await prCheckRun(f.context);
    expect(checkedPrecheck).toHaveBeenCalledWith(
      f.context,
      "/repo",
      "corekraft/kore",
      12,
      ["bot"],
    );
    expect(f.stdout).toHaveBeenCalledWith(
      `PR #12: ready for the judge\n${LINE}`,
    );
  });

  it("prints no evidence warning for a report whose evidence was never read, such as one stopped at its declaration", async () => {
    const f = arrange(
      {
        ...READY,
        ok: false,
        failures: [{ category: "declaration", item: "declaration" }],
      },
      [],
    );
    vi.mocked(checkedPrecheck).mockResolvedValue(report(undefined));
    expect(await prCheckRun(f.context)).toBe(1);
    expect(f.stdout).toHaveBeenCalledWith(
      "PR #12: fix these, push, then run harness pr check once more\n  declaration: declaration\n",
    );
  });
});

describe("harness pr check adds the unit spec mock audit of the PR head, and never fails on it", () => {
  it("prints each new mock violation as an audit and exits 0", async () => {
    const f = arrange(READY, []);
    vi.mocked(mockAudits).mockResolvedValue([
      {
        item: "unit-spec-mock",
        file: "a.spec.ts",
        line: 4,
        detail: "unmocked b.ts: mock it",
        fix: "mock the dependency",
      },
    ]);
    expect(await prCheckRun(f.context)).toBe(0);
    expect(mockAudits).toHaveBeenCalledWith(f.context.deps, "/repo", undefined);
    expect(f.stdout).toHaveBeenCalledWith(
      "PR #12: ready for the judge\naudit: unit-spec-mock a.spec.ts:4: unmocked b.ts: mock it; fix: mock the dependency; reported, not sent back\n",
    );
  });
});

describe("harness pr check says when an earlier status draws the warning", () => {
  it("says an earlier status draws the warning only when no clean merge of main carries it to the head", () => {
    expect(prCheckCommand.help?.purpose).toContain(
      "when the status is on an earlier commit (with the verdict-carry flag on in the local overlay, only one that no clean merge of main carries to the head)",
    );
  });
});
