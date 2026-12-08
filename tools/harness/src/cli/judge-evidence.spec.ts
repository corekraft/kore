import { beforeEach, describe, expect, it, vi } from "vitest";
import { judgeEvidence } from "../evidence/index.js";
import { JudgeError, type AuditFinding } from "../judge/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf } from "./judge-command-support.js";
import { judgeEvidenceValidOn } from "./judge-evidence-valid-flag.js";
import { recordEvidence, withEvidence } from "./judge-evidence.js";

vi.mock("../evidence/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../evidence/index.js")>()),
  judgeEvidence: vi.fn(),
}));
vi.mock("./judge-evidence-valid-flag.js", () => ({
  judgeEvidenceValidOn: vi.fn(),
}));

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
const PROFILE = finding("evidence-profile");
const written = (fake: ReturnType<typeof fakeLedger>) =>
  fake.write.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.mocked(judgeEvidence).mockResolvedValue([]);
  vi.mocked(judgeEvidenceValidOn).mockResolvedValue(false);
});

describe("withEvidence reads the change evidence onto the judge's report", () => {
  it("reads the findings for the report's head and puts them on the report", async () => {
    vi.mocked(judgeEvidence).mockResolvedValue([MISSING]);
    const c = context();
    expect(await withEvidence(c, "/r", "o/k", CHECKED)).toEqual({
      ...CHECKED,
      evidence: [MISSING],
    });
    expect(judgeEvidence).toHaveBeenCalledWith(runner, {
      pr: 42,
      repo: "o/k",
      root: "/r",
      head: HEAD,
    });
  });

  it("reads nothing for a report that stopped at its declaration", async () => {
    const stopped = reportOf({ declaration: { ok: false } });
    expect(await withEvidence(context(), "/r", "o/k", stopped)).toBe(stopped);
    expect(judgeEvidence).not.toHaveBeenCalled();
  });

  it("turns a failed read into an unreadable finding, so the audit item never stops the judge", async () => {
    vi.mocked(judgeEvidence).mockRejectedValue(new JudgeError("HTTP 403."));
    const out = await withEvidence(context(), "/r", "o/k", CHECKED);
    expect(out.evidence).toEqual([
      {
        item: "evidence-unreadable",
        file: "kore/evidence status",
        detail: "HTTP 403.",
        fix: "check `gh auth status`, then rerun harness judge precheck 42",
      },
    ]);
  });

  it("rethrows an error it did not expect", async () => {
    const bug = new Error("bug");
    vi.mocked(judgeEvidence).mockRejectedValue(bug);
    await expect(withEvidence(context(), "/r", "o/k", CHECKED)).rejects.toBe(
      bug,
    );
  });
});

describe("withEvidence under the judge-evidence-valid flag", () => {
  it("asks for the proof check and marks the report for an evidence review when the flag is on", async () => {
    vi.mocked(judgeEvidenceValidOn).mockResolvedValue(true);
    const c = context();
    expect(await withEvidence(c, "/r", "o/k", CHECKED)).toEqual({
      ...CHECKED,
      evidence: [],
      evidenceReview: true,
    });
    expect(judgeEvidenceValidOn).toHaveBeenCalledWith(c);
    expect(judgeEvidence).toHaveBeenCalledWith(runner, {
      pr: 42,
      repo: "o/k",
      root: "/r",
      head: HEAD,
      valid: true,
    });
  });

  it("neither asks for the proof check nor marks the report when the flag is off", async () => {
    const out = await withEvidence(context(), "/r", "o/k", CHECKED);
    expect(out).not.toHaveProperty("evidenceReview");
    expect(vi.mocked(judgeEvidence).mock.calls[0]?.[1]).not.toHaveProperty(
      "valid",
    );
  });

  it("reads no flag for a report that stopped at its declaration", async () => {
    await withEvidence(
      context(),
      "/r",
      "o/k",
      reportOf({ declaration: { ok: false } }),
    );
    expect(judgeEvidenceValidOn).not.toHaveBeenCalled();
  });
});

describe("recordEvidence writes the would-refuse and would-pass-missing events", () => {
  it("writes one would-refuse naming the PR, its head and every reason", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({
        ok: false,
        head: HEAD,
        idea: "#2206",
        evidence: [MISSING, PROFILE, MISSING],
      }),
    );
    expect(written(fake)).toEqual([
      {
        source: "github",
        kind: "evidence.would-refuse",
        occurredAt: "2026-01-02T03:04:05.000Z",
        number: 42,
        head: HEAD,
        label: "evidence-missing,evidence-profile",
        idea: "#2206",
      },
    ]);
  });

  it("writes a would-pass with evidence missing as its own event when the verdict passes", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ head: HEAD, evidence: [MISSING] }),
    );
    expect(written(fake)).toEqual([
      expect.objectContaining({ kind: "evidence.would-refuse" }),
      {
        source: "github",
        kind: "evidence.would-pass-missing",
        occurredAt: "2026-01-02T03:04:05.000Z",
        number: 42,
        head: HEAD,
        label: "evidence-missing",
      },
    ]);
  });

  it("writes no would-pass-missing when the evidence is there but stale or off-profile", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ head: HEAD, evidence: [PROFILE] }),
    );
    expect(written(fake)).toEqual([
      expect.objectContaining({ kind: "evidence.would-refuse" }),
    ]);
  });

  it("writes nothing when the evidence holds, or was never read", async () => {
    const fake = fakeLedger();
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ head: HEAD, evidence: [] }),
    );
    await recordEvidence(context(), fake.ledger, reportOf({ head: HEAD }));
    expect(fake.write).not.toHaveBeenCalled();
    expect(fake.list).not.toHaveBeenCalled();
  });
});

describe("withEvidence under the judge-evidence-valid flag", () => {
  it("asks for the proof check and marks the report for an evidence review when the flag is on", async () => {
    vi.mocked(judgeEvidenceValidOn).mockResolvedValue(true);
    const c = context();
    expect(await withEvidence(c, "/r", "o/k", CHECKED)).toEqual({
      ...CHECKED,
      evidence: [],
      evidenceReview: true,
    });
    expect(judgeEvidenceValidOn).toHaveBeenCalledWith(c);
    expect(judgeEvidence).toHaveBeenCalledWith(runner, {
      pr: 42,
      repo: "o/k",
      root: "/r",
      head: HEAD,
      valid: true,
    });
  });

  it("neither asks for the proof check nor marks the report when the flag is off", async () => {
    const out = await withEvidence(context(), "/r", "o/k", CHECKED);
    expect(out).not.toHaveProperty("evidenceReview");
    expect(vi.mocked(judgeEvidence).mock.calls[0]?.[1]).not.toHaveProperty(
      "valid",
    );
  });

  it("reads no flag for a report that stopped at its declaration", async () => {
    await withEvidence(
      context(),
      "/r",
      "o/k",
      reportOf({ declaration: { ok: false } }),
    );
    expect(judgeEvidenceValidOn).not.toHaveBeenCalled();
  });
});

describe("recordEvidence writes each event once, and names a rejected one", () => {
  it("writes an event once, so a rerun at the same head with the same reasons adds nothing", async () => {
    const fake = fakeLedger([
      { number: 42, head: HEAD, label: "evidence-missing" },
    ]);
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ head: HEAD, evidence: [MISSING] }),
    );
    expect(fake.write).not.toHaveBeenCalled();
    expect(fake.list.mock.calls).toEqual([
      [{ kind: "evidence.would-refuse" }],
      [{ kind: "evidence.would-pass-missing" }],
    ]);
  });

  it("writes again at a new head, or for another PR", async () => {
    const fake = fakeLedger([
      { number: 42, head: "abc1234", label: "evidence-missing" },
      { number: 7, head: HEAD, label: "evidence-missing" },
    ]);
    await recordEvidence(
      context(),
      fake.ledger,
      reportOf({ ok: false, head: HEAD, evidence: [MISSING] }),
    );
    expect(fake.write).toHaveBeenCalledTimes(1);
  });

  it("refuses a rejected event, naming the kind and the fix", async () => {
    const fake = fakeLedger([], { ok: false, field: "head", message: "bad." });
    await expect(
      recordEvidence(
        context(),
        fake.ledger,
        reportOf({ ok: false, head: HEAD, evidence: [MISSING] }),
      ),
    ).rejects.toThrow(
      new JudgeError(
        "The precheck ran, but its evidence.would-refuse event was rejected: bad. Fix the ledger, then rerun `harness judge precheck 42`.",
      ),
    );
  });
});
