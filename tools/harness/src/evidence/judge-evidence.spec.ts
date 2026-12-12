import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError, type AuditFinding } from "../judge/index.js";
import { evidenceAudits } from "./audit.js";
import { judgeEvidence } from "./judge-evidence.js";
import { EvidenceReadError } from "./read-error.js";
import {
  PROFILE_ITEM,
  profileFindings,
  unprovenFindings,
} from "./profile-match.js";
import { changeOf, profileOf, type Profile } from "./profile.js";
import { sectionIn } from "./section.js";
import { FakeRunner } from "./write-support.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
}));
vi.mock("./audit.js", () => ({ evidenceAudits: vi.fn() }));
vi.mock("./profile.js", () => ({ changeOf: vi.fn(), profileOf: vi.fn() }));
vi.mock("./profile-match.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./profile-match.js")>()),
  profileFindings: vi.fn(),
  unprovenFindings: vi.fn(),
}));
vi.mock("./section.js", () => ({ sectionIn: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const INPUT = { pr: 12, repo: "corekraft/kore", root: "/repo", head: HEAD };
const BODY = "body\n\nSafety pattern: no-behaviour-change";
const CODE: Profile = {
  name: "code",
  from: "shape:impl",
  diagram: true,
  proof: "tests",
};
const NONE = { docsOnly: false, structural: false };
const STALE: AuditFinding = {
  item: "evidence-stale",
  file: "kore/evidence status",
  detail: "stale",
  fix: "rerun",
};
const SKIPPED: AuditFinding = {
  item: PROFILE_ITEM,
  file: "PR body",
  detail: "no diagram",
  fix: "--diagram",
};

const github = (view: unknown, code = 0): FakeRunner =>
  new FakeRunner([
    {
      match: (command, args) =>
        command === "gh" && args[0] === "pr" && args[1] === "view",
      result: {
        code,
        stdout: JSON.stringify(view),
        stderr: code === 0 ? "" : "HTTP 403",
      },
    },
  ]);
const VIEW = { body: BODY, labels: [{ name: "shape:impl" }, { name: "x" }] };

beforeEach(() => {
  vi.mocked(evidenceAudits).mockResolvedValue([]);
  vi.mocked(sectionIn).mockReturnValue("## Evidence");
  vi.mocked(changeOf).mockResolvedValue(NONE);
  vi.mocked(profileOf).mockReturnValue(CODE);
  vi.mocked(profileFindings).mockReturnValue([]);
  vi.mocked(unprovenFindings).mockReturnValue([]);
});

describe("judgeEvidence", () => {
  it("finds nothing when the evidence is on the head and the section carries every part its profile needs", async () => {
    const runner = github(VIEW);
    expect(await judgeEvidence(runner, INPUT)).toEqual([]);
    expect(runner.calls[0]?.args).toEqual([
      "pr",
      "view",
      "12",
      "--repo",
      "corekraft/kore",
      "--json",
      "body,labels,files,baseRefName",
    ]);
    expect(evidenceAudits).toHaveBeenCalledWith(runner, {
      ...INPUT,
      body: BODY,
    });
    expect(profileOf).toHaveBeenCalledWith(["shape:impl", "x"], BODY, NONE);
    expect(profileFindings).toHaveBeenCalledWith(12, CODE, "## Evidence");
  });

  it("names both a stale status and a part the profile needs", async () => {
    vi.mocked(evidenceAudits).mockResolvedValue([STALE]);
    vi.mocked(profileFindings).mockReturnValue([SKIPPED]);
    expect(await judgeEvidence(github(VIEW), INPUT)).toEqual([STALE, SKIPPED]);
  });

  it("reads no profile when the body has no Evidence section, which the status audit already names", async () => {
    vi.mocked(evidenceAudits).mockResolvedValue([STALE]);
    vi.mocked(sectionIn).mockReturnValue(undefined);
    expect(await judgeEvidence(github(VIEW), INPUT)).toEqual([STALE]);
    expect(profileOf).not.toHaveBeenCalled();
  });

  it("names a profile that cannot be chosen, such as two shape labels, as a profile finding", async () => {
    vi.mocked(profileOf).mockImplementation(() => {
      throw new JudgeError("The PR carries 2 shape labels.");
    });
    expect(await judgeEvidence(github(VIEW), INPUT)).toEqual([
      {
        item: PROFILE_ITEM,
        file: "PR labels",
        detail: "The PR carries 2 shape labels.",
        fix: "fix the PR's shape label or Safety pattern line, then run harness pr evidence 12",
      },
    ]);
  });

  it("rethrows an error it did not expect", async () => {
    const bug = new Error("bug");
    vi.mocked(profileOf).mockImplementation(() => {
      throw bug;
    });
    await expect(judgeEvidence(github(VIEW), INPUT)).rejects.toBe(bug);
  });

  it("refuses when gh cannot read the PR, naming the cause and the fix", async () => {
    await expect(judgeEvidence(github(VIEW, 1), INPUT)).rejects.toThrow(
      new JudgeError(
        "gh pr view failed for PR #12: HTTP 403. Check `gh auth status`, then rerun.",
      ),
    );
  });

  it("refuses an unreadable view, and reads no label from a label with no name", async () => {
    await expect(judgeEvidence(github({ labels: [] }), INPUT)).rejects.toThrow(
      new JudgeError(
        "gh returned unreadable output for PR #12. Check `gh auth status`, then rerun.",
      ),
    );
    await judgeEvidence(github({ body: BODY, labels: [{}, "x"] }), INPUT);
    expect(profileOf).toHaveBeenLastCalledWith([], BODY, NONE);
  });
});

describe("judgeEvidence names a failed gh read as a read failure", () => {
  it("refuses a failed gh read as a read failure, not as unreadable output", async () => {
    await expect(judgeEvidence(github(VIEW, 1), INPUT)).rejects.toBeInstanceOf(
      EvidenceReadError,
    );
  });
});

describe("judgeEvidence reads the change its changed paths make", () => {
  it("reads the change from the PR's changed paths, so a docs-only change reaches its profile", async () => {
    const runner = github({ ...VIEW, files: [{ path: "README.md" }] });
    await judgeEvidence(runner, INPUT);
    expect(changeOf).toHaveBeenCalledWith(runner, INPUT, ["README.md"]);
  });
});

describe("judgeEvidence checks that the evidence proves the change only when asked", () => {
  const UNPROVEN: AuditFinding = {
    item: "evidence-unproven",
    file: "PR body",
    detail: "no named test proves it",
    fix: "--test",
  };

  it("adds the unproven finding after the profile findings when valid is set", async () => {
    vi.mocked(profileFindings).mockReturnValue([SKIPPED]);
    vi.mocked(unprovenFindings).mockReturnValue([UNPROVEN]);
    expect(
      await judgeEvidence(github(VIEW), { ...INPUT, valid: true }),
    ).toEqual([SKIPPED, UNPROVEN]);
    expect(unprovenFindings).toHaveBeenCalledWith(12, "## Evidence");
  });

  it("never checks the proof when valid is not set, so the audit stays as it was", async () => {
    vi.mocked(unprovenFindings).mockReturnValue([UNPROVEN]);
    expect(await judgeEvidence(github(VIEW), INPUT)).toEqual([]);
    expect(unprovenFindings).not.toHaveBeenCalled();
  });

  it("checks the proof even when no profile can be chosen", async () => {
    vi.mocked(profileOf).mockImplementation(() => {
      throw new JudgeError("two shapes");
    });
    vi.mocked(unprovenFindings).mockReturnValue([UNPROVEN]);
    const found = await judgeEvidence(github(VIEW), { ...INPUT, valid: true });
    expect(found.map((f) => f.item)).toEqual([
      PROFILE_ITEM,
      "evidence-unproven",
    ]);
  });
});

describe("judgeEvidence lets the audit carry a status across a merge of the PR's base, when asked", () => {
  it("hands the audit the PR's base branch when carryOn is set", async () => {
    await judgeEvidence(github({ ...VIEW, baseRefName: "main" }), {
      ...INPUT,
      carryOn: true,
    });
    expect(evidenceAudits).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ carry: { base: "main" } }),
    );
  });
});
