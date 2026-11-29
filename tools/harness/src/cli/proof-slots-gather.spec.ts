import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryTree } from "../capability/index.js";
import { readDomainDocuments, type Capability } from "../kb/index.js";
import {
  buildWorkGraph,
  GraphBuildError,
  readGraphIssues,
  readRanking,
} from "../plan/index.js";
import { ProofError, readRehearsals, slotCandidates } from "../proof/index.js";
import type { CommandContext } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { gh, repoName } from "./queue-gh.js";
import { positionsOf } from "./proof-slots-lanes.js";
import { gatherSlots } from "./proof-slots-gather.js";

// Factory mocks: each read is a unit of its own, so this spec runs only the gather's own logic. The plan and proof classes stay real, since the gather tells them apart.
vi.mock("../capability/index.js", () => ({ repositoryTree: vi.fn() }));
vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  buildWorkGraph: vi.fn(),
  readGraphIssues: vi.fn(),
  readRanking: vi.fn(),
}));
vi.mock("../proof/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../proof/index.js")>()),
  readRehearsals: vi.fn(),
  slotCandidates: vi.fn(),
}));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), repoName: vi.fn() }));
vi.mock("./proof-slots-lanes.js", () => ({ positionsOf: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";

/** A capability as readDomainDocuments returns it: every field present, the flag guarded by name or by none. */
function capability(name: string | undefined, items: number[]): Capability {
  const flag: Capability["flag"] =
    name === undefined
      ? { kind: "none", reason: "no guard yet" }
      : { kind: "flag", name };
  return {
    file: "docs/domains/x/CAPABILITIES.md",
    domain: "x",
    line: 1,
    id: name ?? "unguarded",
    title: "a capability",
    status: "decided",
    flag,
    products: [],
    items,
    decidedBy: [],
    environments: new Map(),
  };
}

function contextOf(json = false): CommandContext {
  return contextWith(
    {
      runner: { run: vi.fn() },
      root: () => Promise.resolve(ROOT),
      fs: {},
      clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
      stdout: vi.fn(),
      stderr: vi.fn(),
    },
    {},
    json,
  );
}

/** The gh call the gather makes for open pull requests returns these rows. */
function pullRows(rows: unknown): void {
  vi.mocked(gh).mockResolvedValue(JSON.stringify(rows));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repositoryTree).mockResolvedValue({
    files: () => [],
    read: () => null,
  });
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities: [capability("ingress-agentgateway", [11])],
    problems: [],
  });
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue([]);
  vi.mocked(buildWorkGraph).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(readRanking).mockResolvedValue(null);
  vi.mocked(positionsOf).mockReturnValue(new Map());
  vi.mocked(readRehearsals).mockResolvedValue([]);
  vi.mocked(slotCandidates).mockReturnValue([]);
  pullRows([]);
});

describe("gatherSlots: refusals", () => {
  it("refuses a capability record that cannot be read, naming its file, line and fix", async () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      capabilities: [],
      problems: [
        {
          file: "docs/domains/x/CAPABILITIES.md",
          line: 7,
          message: "capability x: status is missing",
          fix: "add a status line",
        },
      ],
    });
    await expect(gatherSlots(contextOf(), ROOT)).rejects.toThrow(ProofError);
    await expect(gatherSlots(contextOf(), ROOT)).rejects.toThrow(
      /CAPABILITIES\.md:7.*add a status line/,
    );
  });

  it("refuses a work graph the planner cannot build, with the planner's own message", async () => {
    vi.mocked(buildWorkGraph).mockImplementation(() => {
      throw new GraphBuildError(
        "Issue #5 is listed twice. List each issue once.",
      );
    });
    await expect(gatherSlots(contextOf(), ROOT)).rejects.toThrow(
      /Issue #5 is listed twice/,
    );
  });

  it("refuses open pull request output that is not a list, naming the fix", async () => {
    vi.mocked(gh).mockResolvedValue("{}");
    await expect(gatherSlots(contextOf(), ROOT)).rejects.toThrow(
      /unreadable pull request rows; rerun the command/,
    );
  });
});

describe("gatherSlots: what it hands the planner", () => {
  it("gives each flag the items of every capability that names it, and skips a capability with no flag", async () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      capabilities: [
        capability("ingress-agentgateway", [11]),
        capability("ingress-agentgateway", [12, 11]),
        capability(undefined, [99]),
      ],
      problems: [],
    });
    await gatherSlots(contextOf(), ROOT);
    const { flags } = vi.mocked(slotCandidates).mock.calls[0]?.[0] ?? {};
    expect([...(flags ?? new Map()).entries()]).toEqual([
      ["ingress-agentgateway", [11, 12]],
    ]);
  });

  it("reads each open pull request's head and the issues its body refs", async () => {
    pullRows([
      { number: 4, headRefOid: HEAD, body: "Refs #11\n\nsender: x\n" },
      { number: 5, headRefOid: HEAD, body: "no reference here" },
    ]);
    await gatherSlots(contextOf(), ROOT);
    expect(vi.mocked(slotCandidates).mock.calls[0]?.[0].pulls).toEqual([
      { number: 4, head: HEAD, issues: [11] },
      { number: 5, head: HEAD, issues: [] },
    ]);
  });

  it("orders each issue by the position lanes-ready gives it", async () => {
    vi.mocked(positionsOf).mockReturnValue(new Map([[11, 3]]));
    await gatherSlots(contextOf(), ROOT);
    const orderOf = vi.mocked(slotCandidates).mock.calls[0]?.[0].orderOf;
    expect(orderOf?.(11)).toBe(3);
    expect(orderOf?.(12)).toBeUndefined();
  });

  it("reads the rehearsal records under the repository root", async () => {
    await gatherSlots(contextOf(), ROOT);
    expect(vi.mocked(readRehearsals)).toHaveBeenCalledWith(
      expect.anything(),
      ROOT,
    );
  });
});
