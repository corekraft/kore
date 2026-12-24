import { beforeEach, describe, expect, it, vi } from "vitest";
import { scan, WITHHELD } from "./retro-scan.js";
import { add, sourcesOf, warning, wireSessions } from "./retro-scan-support.js";

vi.mock("./retro-transcript.js", () => ({
  parseTranscript: vi.fn(),
}));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));

const scanOf = (ids: string[], options?: Parameters<typeof scan>[1]) =>
  scan(sourcesOf(ids), options);

beforeEach(wireSessions);

describe("scan: a withheld transcript's guard excerpts", () => {
  it("leaves the excerpt of a withheld transcript's guard block out of guardEvidence, and keeps its block count", async () => {
    add("alpha", {
      guards: { "role-worktree": { blocks: 1, warnings: 0 } },
      guardBlocks: [
        { rule: "role-worktree", line: 4, excerpt: "synthetic block alpha" },
      ],
    });
    add("bravo", {
      guards: { "role-worktree": { blocks: 1, warnings: 0 } },
      guardBlocks: [
        { rule: "role-worktree", line: 6, excerpt: "synthetic block bravo" },
      ],
    });

    const report = await scanOf(["alpha", "bravo"], {
      evidence: true,
      withheld: new Set(["alpha"]),
    });

    expect(report.guards).toEqual({
      "role-worktree": { blocks: 2, warnings: 0 },
    });
    expect(report.guardEvidence).toEqual({
      "role-worktree": [
        { session: "alpha", line: 4, excerpt: WITHHELD },
        { session: "bravo", line: 6, excerpt: "synthetic block bravo" },
      ],
    });
    expect(JSON.stringify(report)).not.toContain("synthetic block alpha");
  });

  it("keeps each other transcript's location where it was, when a withheld one holds a slot of the cap", async () => {
    const bravo = Array.from({ length: 20 }, (_, i) => ({
      rule: "role-worktree",
      line: i + 2,
      excerpt: `synthetic block bravo ${i + 1}`,
    }));
    add("alpha", {
      guardBlocks: [
        { rule: "role-worktree", line: 1, excerpt: "synthetic block alpha" },
      ],
    });
    add("bravo", { guardBlocks: bravo });
    const shown = (report: Awaited<ReturnType<typeof scanOf>>) =>
      report.guardEvidence?.["role-worktree"]?.filter(
        (location) => location.session === "bravo",
      );

    const plain = await scanOf(["alpha", "bravo"], { evidence: true });
    const withheld = await scanOf(["alpha", "bravo"], {
      evidence: true,
      withheld: new Set(["alpha"]),
    });

    expect(shown(withheld)).toEqual(shown(plain));
  });
});

describe("scan: a withheld transcript's overridden warnings", () => {
  it("leaves the excerpt and the glob of a withheld transcript's overridden warning out of the audit evidence, and keeps its overridden count", async () => {
    add("alpha", {
      warnings: [warning("bare-glob", 7, "skills/*/SKILL.md")],
      outcome: () => "overridden",
    });
    add("bravo", {
      warnings: [warning("bare-glob", 8, "docs/*.md")],
      outcome: () => "overridden",
    });

    const report = await scanOf(["alpha", "bravo"], {
      evidence: true,
      auditRules: ["bare-glob"],
      withheld: new Set(["alpha"]),
    });

    expect(report.rules.audit[0]).toMatchObject({
      rule: "bare-glob",
      overridden: 2,
    });
    expect(report.overriddenEvidence).toEqual({
      "bare-glob": [
        { session: "alpha", line: 7, excerpt: WITHHELD, glob: WITHHELD },
        { session: "bravo", line: 8, excerpt: "ls 8", glob: "docs/*.md" },
      ],
    });
    expect(JSON.stringify(report)).not.toContain("skills/*/SKILL.md");
  });
});

describe("scan: a withheld transcript's failure errors", () => {
  it("replaces the error text of a withheld transcript's failure with the note, and keeps its count", async () => {
    add("alpha", {
      failures: [{ tool: "Bash", error: "synthetic failure alpha" }],
    });
    add("bravo", {
      failures: [{ tool: "Bash", error: "synthetic failure bravo" }],
    });

    const report = await scanOf(["alpha", "bravo"], {
      withheld: new Set(["alpha"]),
    });

    expect(report.failures).toEqual([
      { tool: "Bash", error: WITHHELD, count: 1 },
      { tool: "Bash", error: "synthetic failure bravo", count: 1 },
    ]);
    expect(JSON.stringify(report)).not.toContain("synthetic failure alpha");
  });
});

describe("scan: a withheld transcript's correction", () => {
  it("names a correction that a withheld transcript shares by its locations, not by its words, and keeps its session count", async () => {
    const shared = (phrase: string) => ({
      alpha: [{ phrase, line: 2 }],
      bravo: [{ phrase, line: 2 }],
    });
    const named = async (phrase: string) => {
      const { alpha, bravo } = shared(phrase);
      add("alpha", { phrases: alpha });
      add("bravo", { phrases: bravo });
      return (
        await scanOf(["alpha", "bravo"], { withheld: new Set(["alpha"]) })
      ).corrections;
    };

    const first = await named("never edit the manifests");
    const second = await named("a different sentence entirely");

    expect(second[0]?.id).toBe(first[0]?.id);
    expect(first[0]).toEqual({
      id: expect.any(String),
      sessions: 2,
      evidence: [
        { session: "alpha", line: 2 },
        { session: "bravo", line: 2 },
      ],
    });
    expect(JSON.stringify(second)).not.toContain("entirely");
  });
});

describe("scan: no transcript withheld", () => {
  it("prints the report as before when the withheld set is empty", async () => {
    add("alpha", {
      guardBlocks: [{ rule: "role-worktree", line: 4, excerpt: "x" }],
      failures: [{ tool: "Bash", error: "y" }],
    });

    const plain = await scanOf(["alpha"], { evidence: true });
    const none = await scanOf(["alpha"], {
      evidence: true,
      withheld: new Set(),
    });

    expect(none).toEqual(plain);
  });
});
