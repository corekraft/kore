import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorCheck,
  JudgeError,
  readPr,
  type AuditFinding,
  type AuthorCheck,
  type PrView,
  type Report,
} from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceAudits } from "../evidence/index.js";
import {
  checkedPrecheck,
  failed,
  openJudgeLedger,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { prCheckRun } from "./pr-check-command.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
  authorCheck: vi.fn<(report: unknown) => AuthorCheck>(),
  readPr: vi.fn<(...args: unknown[]) => Promise<PrView>>(),
}));
vi.mock("../evidence/index.js", () => ({
  evidenceAudits:
    vi.fn<(runner: unknown, input: unknown) => Promise<AuditFinding[]>>(),
}));
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn<(...args: unknown[]) => Promise<Report>>(),
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<unknown>>(),
  prNumber: (operand: string | undefined) => Number(operand),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
  reviewersOf:
    vi.fn<(context: CommandContext, repo: string) => Promise<string[]>>(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const PR_VIEW: PrView = {
  baseSha: "fedcba9876543210fedcba9876543210fedcba98",
  body: "BODY",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};
const MISSING: AuditFinding = {
  item: "evidence-missing",
  file: "kore/evidence status",
  detail: `no kore/evidence status on head ${HEAD.slice(0, 12)} or on an earlier commit of PR #12`,
  fix: "run harness pr evidence 12 --run '<command>' to write the Evidence section and post the kore/evidence status on the head",
};
const LINE = `audit: evidence-missing kore/evidence status: ${MISSING.detail}; fix: ${MISSING.fix}; reported, not sent back\n`;
const READY: AuthorCheck = { pr: 12, ok: true, failures: [], pending: [] };

const report = (declarationOk: boolean): Report => ({
  pr: 12,
  ok: false,
  reviewers: [],
  pattern: undefined,
  idea: undefined,
  declaration: declarationOk
    ? { ok: true }
    : { ok: false, reason: "no Safety pattern line" },
});

/** Wires the judge run and the evidence read; returns what the command printed. */
function arrange(view: AuthorCheck, evidence: AuditFinding[], json = false) {
  const stdout = vi.fn<(text: string) => void>();
  const record = vi.fn<(event: unknown) => Promise<unknown>>();
  record.mockResolvedValue({ ok: true });
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(report(true));
  vi.mocked(authorCheck).mockReturnValue(view);
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(evidenceAudits).mockResolvedValue(evidence);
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

describe("harness pr check reads the PR's head and body for the evidence check", () => {
  it("reads the PR and checks the evidence against its head, body and repository", async () => {
    const f = arrange(READY, []);
    await prCheckRun(f.context);
    expect(readPr).toHaveBeenCalledWith(
      f.context,
      "/repo",
      "corekraft/kore",
      12,
    );
    expect(evidenceAudits).toHaveBeenCalledWith(expect.anything(), {
      pr: 12,
      repo: "corekraft/kore",
      root: "/repo",
      head: HEAD,
      body: "BODY",
    });
  });

  it("does not read the evidence when the declaration does not read, since the writer fixes that first", async () => {
    const f = arrange(
      {
        ...READY,
        ok: false,
        failures: [{ category: "declaration", item: "declaration" }],
      },
      [],
    );
    vi.mocked(checkedPrecheck).mockResolvedValue(report(false));
    expect(await prCheckRun(f.context)).toBe(1);
    expect(readPr).not.toHaveBeenCalled();
    expect(evidenceAudits).not.toHaveBeenCalled();
  });

  it("names a failed evidence read through the shared failure path, and records nothing", async () => {
    const f = arrange(READY, []);
    const unreadable = new JudgeError("gh api could not read the statuses");
    vi.mocked(evidenceAudits).mockRejectedValue(unreadable);
    expect(await prCheckRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(f.context, unreadable);
    expect(openJudgeLedger).not.toHaveBeenCalled();
  });
});
