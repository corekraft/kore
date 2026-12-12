import { beforeEach, describe, expect, it, vi } from "vitest";
import { EvidenceReadError, judgeEvidence } from "../evidence/index.js";
import { type AuditFinding } from "../judge/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf } from "./judge-command-support.js";
import { judgeEvidenceValidOn } from "./judge-evidence-valid-flag.js";
import { recordEvidence, withEvidence } from "./judge-evidence.js";

vi.mock("../judge/index.js", () => ({ JudgeError: class extends Error {} }));
vi.mock("../evidence/index.js", async () => {
  const { JudgeError } = await import("../judge/index.js");
  return {
    EvidenceReadError: class extends JudgeError {},
    MISSING_ITEM: "evidence-missing",
    judgeEvidence: vi.fn(),
  };
});
vi.mock("./judge-evidence-valid-flag.js", () => ({
  judgeEvidenceValidOn: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({ verdictCarryOn: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const runner = { run: vi.fn() };
const context = () => contextWith({ clock: CLOCK, runner }, {}, false);
const CHECKED = reportOf({
  head: HEAD,
  checks: {
    ci: { result: "pass" },
    scan: { result: "pass" },
    coverage: { result: "pass" },
    principlesReview: { result: "pass" },
  },
});
const finding = (item: string): AuditFinding => ({
  item,
  file: "kore/evidence status",
  detail: `${item} detail`,
  fix: "rerun",
});
const MISSING = finding("evidence-missing");
const DETAIL =
  "gh pr diff failed for PR #42: HTTP 500. Check `gh auth status`, then rerun harness pr evidence 42, or harness judge precheck 42 when the judge read it.";
const READ_FAILED: AuditFinding = {
  item: "evidence-read-failed",
  file: "kore/evidence status",
  detail: DETAIL,
  fix: "check `gh auth status`, then rerun harness judge precheck 42",
};
const written = (fake: ReturnType<typeof fakeLedger>) =>
  fake.write.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.mocked(judgeEvidence).mockResolvedValue([]);
  vi.mocked(judgeEvidenceValidOn).mockResolvedValue(false);
});

describe("withEvidence names a failed read apart from unreadable evidence", () => {
  it("puts a failed read on the report as evidence-read-failed, with the read that failed", async () => {
    vi.mocked(judgeEvidence).mockRejectedValue(new EvidenceReadError(DETAIL));
    const out = await withEvidence(context(), "/r", "o/k", CHECKED);
    expect(out.evidence).toEqual([READ_FAILED]);
  });
});

describe("recordEvidence writes no would-refuse for a failed read", () => {
  it("writes nothing when the only finding is a failed read, so the audit never counts it", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ ok: false, head: HEAD, evidence: [READ_FAILED] }),
    );
    expect(fake.write).not.toHaveBeenCalled();
  });

  it("writes a would-refuse naming only the missing section when a failed read sits beside it", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({
        ok: false,
        head: HEAD,
        idea: "#2206",
        evidence: [READ_FAILED, MISSING],
      }),
    );
    expect(written(fake)).toEqual([
      expect.objectContaining({
        kind: "evidence.would-refuse",
        label: "evidence-missing",
      }),
    ]);
  });
});
