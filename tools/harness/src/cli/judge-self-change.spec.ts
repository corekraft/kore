import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError, modeOf, readInventory } from "../guardrail/index.js";
import { IdeaError, IdeaRepository } from "../idea/index.js";
import {
  carryOf,
  challengedHeads,
  trustOf,
  JudgeError,
  loopSelfChangeOn,
  readChangeCommits,
  readPr,
  selfChangeCheck,
  type Report,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { guardSelfChange } from "./judge-self-change.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  INVENTORY_PATH: ".claude/guardrails.yaml",
  modeOf: vi.fn(),
  readInventory: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  IdeaRepository: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  carryOf: vi.fn(),
  challengedHeads: vi.fn(),
  trustOf: vi.fn(),
  loopSelfChangeOn: vi.fn(),
  readChangeCommits: vi.fn(),
  readPr: vi.fn(),
  selfChangeCheck: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const HEAD = "a".repeat(40);
const TARGET = { root: "/wt", repo: "o/r", reviewers: ["owner"] };

const report = (more: Partial<Report> = {}): Report => ({
  pr: 7,
  ok: true,
  head: HEAD,
  reviewers: ["owner"],
  pattern: "feature-flagged",
  idea: "123",
  declaration: { ok: true },
  checks: {} as NonNullable<Report["checks"]>,
  checklist: [],
  ...more,
});

const context = contextWith({ fs: {}, clock: {} }, {}, false);
const get = vi.fn();

const guard = (given: Report) => guardSelfChange(context, TARGET, given);

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopSelfChangeOn).mockResolvedValue(true);
  vi.mocked(IdeaRepository).mockImplementation(function () {
    return { get } as unknown as IdeaRepository;
  });
  get.mockResolvedValue({ harness: { metric: "m" } });
  vi.mocked(readPr).mockResolvedValue({ headSha: HEAD, comments: [] } as never);
  vi.mocked(readChangeCommits).mockResolvedValue([]);
  vi.mocked(selfChangeCheck).mockReturnValue({ result: "pass" });
  vi.mocked(carryOf).mockResolvedValue({ base: "main", carryOn: false });
  vi.mocked(challengedHeads).mockResolvedValue([HEAD]);
  vi.mocked(readInventory).mockResolvedValue({ guardrails: [] });
  vi.mocked(modeOf).mockReturnValue("enforce");
});

describe("the precheck's self-change gate", () => {
  it("leaves the report as it is while the flag is off", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    const given = report();
    expect(await guard(given)).toBe(given);
    expect(readPr).not.toHaveBeenCalled();
  });

  it("refuses to judge when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    await expect(guard(report())).rejects.toThrow("main checkout");
  });

  it("leaves a PR that names no idea as it is", async () => {
    const { idea: _idea, ...rest } = report();
    const given = rest as Report;
    expect(await guard(given)).toBe(given);
  });

  it("leaves a PR whose idea is not a harness idea as it is", async () => {
    get.mockResolvedValue({});
    const given = report();
    expect(await guard(given)).toBe(given);
  });

  it("adds a passing item for a self-change with its verdict", async () => {
    const done = await guard(report());
    expect(done.ok).toBe(true);
    expect(done.checklist).toEqual([
      {
        item: "loop-challenge",
        rule: "judge-loop-challenge",
        mode: "enforce",
        result: "pass",
      },
    ]);
  });

  it.each(["missing", "fail"] as const)(
    "makes the report not ready when the verdict is %s",
    async (result) => {
      vi.mocked(selfChangeCheck).mockReturnValue({ result, detail: "why" });
      const done = await guard(report());
      expect(done.ok).toBe(false);
      expect(done.checks?.loopChallenge).toEqual({ result, detail: "why" });
    },
  );

  it("only lists a missing verdict while its guardrail is in audit", async () => {
    vi.mocked(modeOf).mockReturnValue("audit");
    vi.mocked(selfChangeCheck).mockReturnValue({ result: "missing" });

    const done = await guard(report());

    expect(modeOf).toHaveBeenCalledWith(
      { guardrails: [] },
      "judge-loop-challenge",
    );
    expect(done.ok).toBe(true);
    expect(done.checklist?.[0]?.mode).toBe("audit");
    expect(done.audited).toEqual(done.checklist);
  });

  it("never makes a report that was not ready ready", async () => {
    expect((await guard(report({ ok: false }))).ok).toBe(false);
  });

  it("asks for a verdict on an idea the main checkout does not hold yet", async () => {
    get.mockRejectedValue(new IdeaError('No idea matches "123".'));
    vi.mocked(selfChangeCheck).mockReturnValue({ result: "missing" });
    expect((await guard(report())).ok).toBe(false);
    expect(selfChangeCheck).toHaveBeenCalled();
  });

  it("refuses to judge a head that moved", async () => {
    vi.mocked(readPr).mockResolvedValue({ headSha: "b".repeat(40) } as never);
    await expect(guard(report())).rejects.toThrow("moved");
  });
});

describe("the self-change gate's inventory read", () => {
  it("refuses an unreadable inventory with an actionable error", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      new GuardrailError(".claude/guardrails.yaml: bad mode."),
    );

    await expect(guard(report())).rejects.toThrow(
      new JudgeError(
        ".claude/guardrails.yaml: bad mode. The judge reads the loop-challenge mode from the inventory; fix it, then rerun.",
      ),
    );
    await expect(guard(report())).rejects.toBeInstanceOf(JudgeError);
    expect(modeOf).not.toHaveBeenCalled();
  });

  it("rethrows an error it did not expect", async () => {
    const bug = new Error("bug");
    vi.mocked(readInventory).mockRejectedValue(bug);

    await expect(guard(report())).rejects.toBe(bug);
  });
});

describe("the self-change gate checks the verdicts against the PR's commits", () => {
  it("passes every commit the PR holds to the check", async () => {
    const commits = [{ sha: "c".repeat(40), parents: 1, message: "Fix" }];
    vi.mocked(readChangeCommits).mockResolvedValue(commits);
    await guard(report());
    expect(selfChangeCheck).toHaveBeenCalledWith(
      expect.anything(),
      ["owner"],
      expect.anything(),
      commits,
      { trust: undefined, heads: [HEAD] },
    );
  });
});

describe("the self-change gate gives the challenger check the heads its carry names", () => {
  it("passes the heads the carry names, read with the repository and git", async () => {
    vi.mocked(carryOf).mockResolvedValue({ base: "main", carryOn: true });
    vi.mocked(challengedHeads).mockResolvedValue([HEAD, "c".repeat(40)]);
    await guard(report());
    expect(challengedHeads).toHaveBeenCalledWith(
      "/wt",
      expect.anything(),
      ["owner"],
      undefined,
      expect.objectContaining({ base: "main", carryOn: true, repo: "o/r" }),
    );
    expect(selfChangeCheck).toHaveBeenCalledWith(
      expect.anything(),
      ["owner"],
      expect.anything(),
      [],
      { trust: undefined, heads: [HEAD, "c".repeat(40)] },
    );
  });
});

describe("the self-change gate gives the challenger check the trust the flag names", () => {
  it("passes the trust to the check and to the heads read for it when marker-known-authors is on", async () => {
    const trust = { owner: "owner" };
    vi.mocked(trustOf).mockResolvedValue(trust);
    await guard(report());
    expect(challengedHeads).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      ["owner"],
      trust,
      expect.anything(),
    );
    expect(selfChangeCheck).toHaveBeenCalledWith(
      expect.anything(),
      ["owner"],
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ trust }),
    );
  });
});

describe("the self-change gate prints the notice for a challenger verdict it leaves out", () => {
  it("prints one line with the count and the pull request, and no name, for a verdict from a bot named as the owner", async () => {
    const noticed: string[] = [];
    const withStderr = contextWith(
      { fs: {}, clock: {}, stderr: (text: string) => noticed.push(text) },
      {},
      false,
    );
    vi.mocked(trustOf).mockResolvedValue({ owner: "owner" });
    vi.mocked(readPr).mockResolvedValue({
      headSha: HEAD,
      comments: [
        {
          body: `<!-- loop-challenge verdict=agree head=${HEAD} -->`,
          author: "owner",
          type: "Bot",
          createdAt: "2026-12-04T10:00:00Z",
        },
      ],
    } as never);
    await guardSelfChange(withStderr, TARGET, report());
    expect(noticed).toEqual([
      "Left out 1 comment on PR #7 that holds a verdict, because its author is not trusted (marker-known-authors).\n",
    ]);
  });
});
