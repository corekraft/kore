import { beforeEach, describe, expect, it, vi } from "vitest";
import { verdictHeads } from "../judge/index.js";
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";
import { EvidenceReadError } from "./read-error.js";
import {
  evidenceAudits,
  MISSING_ITEM,
  STALE_ITEM,
  type EvidenceAuditInput,
} from "./audit.js";
import { digestOf, sectionIn } from "./section.js";

const { JudgeError } = vi.hoisted(() => ({
  JudgeError: class extends Error {},
}));
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError,
  verdictHeads: vi.fn(),
}));

interface FakeResponse {
  match: (command: string, args: readonly string[]) => boolean;
  result: Partial<RunResult>;
}

class FakeRunner implements Runner {
  readonly calls: {
    command: string;
    args: readonly string[];
    options: RunOptions | undefined;
  }[] = [];

  constructor(private readonly responses: readonly FakeResponse[] = []) {}

  run(
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> {
    this.calls.push({ command, args, options });
    const hit = this.responses.find((r) => r.match(command, args));
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...hit?.result });
  }
}
vi.mock("./section.js", () => ({
  digestOf: vi.fn<(section: string) => string>(),
  sectionIn: vi.fn<(body: string) => string | undefined>(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const OLDER = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const DIGEST = `sha256:${"a".repeat(64)}`;
const OTHER = `sha256:${"b".repeat(64)}`;
const SECTION = "## Evidence\n\nHead: `abc`";

const INPUT: EvidenceAuditInput = {
  pr: 12,
  repo: "corekraft/kore",
  root: "/repo",
  head: HEAD,
  body: "BODY",
};

interface Status {
  context: string;
  description: string;
  created_at: string;
}

const EVIDENCE: Status = {
  context: "kore/evidence",
  description: DIGEST,
  created_at: "2026-11-29T10:00:00Z",
};

function github(
  statuses: Record<string, Status[]>,
  commits: string[] = [OLDER, HEAD],
): FakeRunner {
  return new FakeRunner([
    {
      match: (_command, args) =>
        args.includes("repos/corekraft/kore/pulls/12/commits?per_page=100"),
      result: { stdout: JSON.stringify(commits.map((sha) => ({ sha }))) },
    },
    ...commits.map((sha) => ({
      match: (_command: string, args: readonly string[]) =>
        args.includes(
          `repos/corekraft/kore/commits/${sha}/statuses?per_page=100`,
        ),
      result: { stdout: JSON.stringify(statuses[sha] ?? []) },
    })),
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sectionIn).mockReturnValue(SECTION);
  vi.mocked(digestOf).mockReturnValue(DIGEST);
});

describe("evidenceAudits prints nothing when the head's kore/evidence digest matches the body's Evidence section", () => {
  it("returns no finding", async () => {
    const runner = github({ [HEAD]: [EVIDENCE] });
    expect(await evidenceAudits(runner, INPUT)).toEqual([]);
  });

  it("reads the body's section and hashes it, so the match is on the section's text", async () => {
    await evidenceAudits(github({ [HEAD]: [EVIDENCE] }), INPUT);
    expect(sectionIn).toHaveBeenCalledWith("BODY");
    expect(digestOf).toHaveBeenCalledWith(SECTION);
  });

  it("uses the newest kore/evidence status on the head, and ignores statuses of other contexts", async () => {
    vi.mocked(digestOf).mockImplementation((section) =>
      section === SECTION ? DIGEST : OTHER,
    );
    const runner = github({
      [HEAD]: [
        {
          context: "ci",
          description: OTHER,
          created_at: "2026-11-29T12:00:00Z",
        },
        { ...EVIDENCE, description: OTHER, created_at: "2026-11-29T09:00:00Z" },
        { ...EVIDENCE, created_at: "2026-11-29T11:00:00Z" },
      ],
    });
    expect(await evidenceAudits(runner, INPUT)).toEqual([]);
  });
});

describe("evidenceAudits warns stale when the head's digest does not match the body", () => {
  it("names the digest mismatch and the rerun, and is an audit item, not a failure", async () => {
    vi.mocked(digestOf).mockReturnValue(OTHER);
    const findings = await evidenceAudits(
      github({ [HEAD]: [EVIDENCE] }),
      INPUT,
    );
    expect(findings).toEqual([
      {
        item: STALE_ITEM,
        file: "PR body",
        detail: `the kore/evidence digest on ${HEAD.slice(0, 12)} does not match the Evidence section in the body`,
        fix: "run harness pr evidence 12 --run '<command>' to rewrite the Evidence section and post the kore/evidence status on the head",
      },
    ]);
  });

  it("warns stale when the head carries a status but the body holds no Evidence section", async () => {
    vi.mocked(sectionIn).mockReturnValue(undefined);
    const findings = await evidenceAudits(
      github({ [HEAD]: [EVIDENCE] }),
      INPUT,
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.item).toBe(STALE_ITEM);
    expect(findings[0]?.detail).toContain("the body has no Evidence section");
  });
});

describe("evidenceAudits warns stale when the status is only on an earlier commit", () => {
  it("names the earlier commit the status is on, not the head", async () => {
    const findings = await evidenceAudits(
      github({ [OLDER]: [EVIDENCE] }),
      INPUT,
    );
    expect(findings).toEqual([
      {
        item: STALE_ITEM,
        file: "kore/evidence status",
        detail: `the kore/evidence status is on ${OLDER.slice(0, 12)}, an earlier commit, not the head ${HEAD.slice(0, 12)}`,
        fix: "run harness pr evidence 12 --run '<command>' to rewrite the Evidence section and post the kore/evidence status on the head",
      },
    ]);
  });

  it("finds the status on the newest earlier commit that carries one", async () => {
    const middle = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const findings = await evidenceAudits(
      github({ [OLDER]: [EVIDENCE], [middle]: [EVIDENCE] }, [
        OLDER,
        middle,
        HEAD,
      ]),
      INPUT,
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.item).toBe(STALE_ITEM);
    expect(findings[0]?.detail).toContain(middle.slice(0, 12));
  });
});

describe("evidenceAudits warns missing when no commit of the PR carries a kore/evidence status", () => {
  it("names the missing status and the rerun, as an audit item", async () => {
    const findings = await evidenceAudits(github({}), INPUT);
    expect(findings).toEqual([
      {
        item: MISSING_ITEM,
        file: "kore/evidence status",
        detail: `no kore/evidence status on head ${HEAD.slice(0, 12)} or on an earlier commit of PR #12`,
        fix: "run harness pr evidence 12 --run '<command>' to write the Evidence section and post the kore/evidence status on the head",
      },
    ]);
  });

  it("ignores a status of another context on an earlier commit", async () => {
    const findings = await evidenceAudits(
      github({
        [OLDER]: [
          {
            context: "ci",
            description: "x",
            created_at: "2026-11-29T10:00:00Z",
          },
        ],
      }),
      INPUT,
    );
    expect(findings).toEqual([expect.objectContaining({ item: MISSING_ITEM })]);
  });
});

describe("evidenceAudits reads gh's answers and names a read that fails", () => {
  it("names the failed statuses read, with the commit, and the check to rerun", async () => {
    const runner = new FakeRunner([
      {
        match: (_command, args) =>
          args.some((a) => a.endsWith("/statuses?per_page=100")),
        result: { code: 1, stderr: "Resource not accessible" },
      },
    ]);
    await expect(evidenceAudits(runner, INPUT)).rejects.toThrow(
      /Resource not accessible[\s\S]*harness pr check 12/,
    );
  });

  it("reports a failed statuses read as a read failure, apart from commits gh returned unreadable", async () => {
    const runner = new FakeRunner([
      {
        match: (_command, args) =>
          args.some((a) => a.endsWith("/statuses?per_page=100")),
        result: { code: 1, stderr: "Resource not accessible" },
      },
    ]);
    await expect(evidenceAudits(runner, INPUT)).rejects.toBeInstanceOf(
      EvidenceReadError,
    );
  });

  it("names the commits read as unreadable when gh returns no list", async () => {
    const runner = new FakeRunner([
      {
        match: (_command, args) =>
          args.includes(
            `repos/corekraft/kore/commits/${HEAD}/statuses?per_page=100`,
          ),
        result: { stdout: "[]" },
      },
      {
        match: (_command, args) =>
          args.includes("repos/corekraft/kore/pulls/12/commits?per_page=100"),
        result: { stdout: "not json" },
      },
    ]);
    await expect(evidenceAudits(runner, INPUT)).rejects.toThrow(JudgeError);
    await expect(evidenceAudits(runner, INPUT)).rejects.not.toBeInstanceOf(
      EvidenceReadError,
    );
  });

  it("asks the repository the statuses of the head, named by owner and name", async () => {
    const runner = github({ [HEAD]: [EVIDENCE] });
    await evidenceAudits(runner, INPUT);
    expect(runner.calls).toContainEqual({
      command: "gh",
      args: [
        "api",
        `repos/corekraft/kore/commits/${HEAD}/statuses?per_page=100`,
      ],
      options: { cwd: "/repo" },
    });
  });
});

describe("evidenceAudits counts an earlier head's status when verdict-carry carries it to the head", () => {
  const CARRY = { base: "main" };
  const MIDDLE = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

  it("finds nothing when the earlier head's status is carried, and asks for the carry", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    const findings = await evidenceAudits(github({ [OLDER]: [EVIDENCE] }), {
      ...INPUT,
      carry: CARRY,
    });
    expect(findings).toEqual([]);
    expect(verdictHeads).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ base: "main", earlierHeads: [OLDER] }),
    );
  });

  it("lets the newest earlier status decide, so a newer uncarried status blocks an older carried one", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    const findings = await evidenceAudits(
      github({ [OLDER]: [EVIDENCE], [MIDDLE]: [EVIDENCE] }, [
        OLDER,
        MIDDLE,
        HEAD,
      ]),
      { ...INPUT, carry: CARRY },
    );
    expect(findings[0]?.detail).toContain(MIDDLE.slice(0, 12));
  });

  it("warns stale on a carried status whose digest does not match the Evidence section", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    vi.mocked(digestOf).mockReturnValue(OTHER);
    const findings = await evidenceAudits(github({ [OLDER]: [EVIDENCE] }), {
      ...INPUT,
      carry: CARRY,
    });
    expect(findings).toHaveLength(1);
    expect(findings[0]?.item).toBe(STALE_ITEM);
    expect(findings[0]?.detail).toContain(OLDER.slice(0, 12));
  });
});
