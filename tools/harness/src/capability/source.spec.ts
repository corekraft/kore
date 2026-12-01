// The production evidence source: each fact read from its owner, `gh` for issues and pull requests, the flag manifest, the ledger's activations and the idea records' live runs in vps. Every dependency is faked (ADR 0098).
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import { findProof, parseManifest, FlagError } from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { TreeDeps } from "../kb/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import { evidenceSource } from "./source.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  findProof: vi.fn(),
  parseManifest: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));

const ROOT = "/repo";

beforeEach(() => {
  vi.clearAllMocks();
});

/** A runner that answers `gh` calls from the given table, keyed by the subcommand and number. */
function gh(
  answers: Record<string, { code?: number; stdout?: string; stderr?: string }>,
): Runner {
  return {
    run: vi.fn((_command: string, args: readonly string[]) => {
      const answer = answers[args.join(" ")];
      return Promise.resolve({
        code: answer?.code ?? 0,
        stdout: answer?.stdout ?? "",
        stderr: answer?.stderr ?? "",
      });
    }),
  } as unknown as Runner;
}

/** A tree whose manifest text is the given value, or absent when undefined. */
function tree(manifest: string | undefined): TreeDeps {
  return {
    files: () => [],
    read: (path) =>
      path === "infra/catalog/flags.yaml" ? (manifest ?? null) : null,
  };
}

function sourceWith(options: {
  runner?: Runner;
  manifest?: string;
  events?: Array<{ label?: string }>;
}) {
  const ledger = {
    list: vi.fn(() => Promise.resolve({ events: options.events ?? [] })),
  };
  return {
    ledger,
    source: evidenceSource({
      runner: options.runner ?? gh({}),
      fs: {} as FileSystem,
      clock: {} as Clock,
      root: ROOT,
      tree: tree(options.manifest),
      ledger: ledger as unknown as Pick<Ledger, "list">,
    }),
  };
}

describe("issue", () => {
  it("reads the state, reason, labels and closing pull requests of an issue from gh", async () => {
    const run = vi.fn(() =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          state: "CLOSED",
          stateReason: "COMPLETED",
          labels: [{ name: "shape:impl" }],
          closedByPullRequestsReferences: [{ number: 2300 }],
        }),
        stderr: "",
      }),
    );
    const { source } = sourceWith({ runner: { run } as unknown as Runner });
    expect(await source.issue(2278)).toEqual({
      closed: true,
      completed: true,
      labels: ["shape:impl"],
      pullRequests: [2300],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "view",
        "2278",
        "--json",
        "state,stateReason,labels,closedByPullRequestsReferences",
      ],
      { cwd: ROOT },
    );
  });

  it("names the issue and gh's own error when gh fails, and never guesses a state", async () => {
    const { source } = sourceWith({
      runner: gh({
        "issue view 2278 --json state,stateReason,labels,closedByPullRequestsReferences":
          { code: 1, stderr: "not found" },
      }),
    });
    await expect(source.issue(2278)).rejects.toThrow(
      "gh issue view 2278 failed: not found",
    );
  });
  it("names the fix when gh fails with no token: GH_TOKEN in CI, or gh auth login on a laptop (#2282)", async () => {
    const { source } = sourceWith({
      runner: gh({
        "issue view 2278 --json state,stateReason,labels,closedByPullRequestsReferences":
          { code: 1, stderr: "HTTP 401" },
      }),
    });
    await expect(source.issue(2278)).rejects.toThrow(
      "gh issue view 2278 failed: HTTP 401. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.",
    );
  });
  it("names the command to run by hand and the version check when gh prints no JSON, so the reader knows the next step", async () => {
    const { source } = sourceWith({
      runner: gh({
        "issue view 2278 --json state,stateReason,labels,closedByPullRequestsReferences":
          { stdout: "not json" },
      }),
    });
    await expect(source.issue(2278)).rejects.toThrow(
      "gh issue view 2278 did not print JSON. Run gh issue view 2278 --json state,stateReason,labels,closedByPullRequestsReferences by hand to see what it prints, and check gh --version for a release that changed its output; then rerun.",
    );
  });
});

describe("pullRequestMerged", () => {
  it("is true when the pull request has a merge time, and false when it has none", async () => {
    const runner = gh({
      "pr view 2300 --json mergedAt": {
        stdout: JSON.stringify({ mergedAt: "2026-11-28T10:00:00Z" }),
      },
      "pr view 2301 --json mergedAt": {
        stdout: JSON.stringify({ mergedAt: null }),
      },
    });
    const { source } = sourceWith({ runner });
    expect(await source.pullRequestMerged(2300)).toBe(true);
    expect(await source.pullRequestMerged(2301)).toBe(false);
  });
});

describe("declaredFlags", () => {
  it("names each flag the manifest declares", async () => {
    vi.mocked(parseManifest).mockReturnValue([
      { name: "kb.health" },
      { name: "orchestrator-tick" },
    ] as ReturnType<typeof parseManifest>);
    const { source } = sourceWith({ manifest: "{}" });
    expect(await source.declaredFlags()).toEqual(
      new Set(["kb.health", "orchestrator-tick"]),
    );
    expect(parseManifest).toHaveBeenCalledWith("{}");
  });

  it("refuses when the manifest is absent, and when it cannot be read", async () => {
    const absent = sourceWith({});
    await expect(absent.source.declaredFlags()).rejects.toThrow(
      "infra/catalog/flags.yaml is missing",
    );
    vi.mocked(parseManifest).mockImplementation(() => {
      throw new FlagError("manifest is not JSON-compatible YAML");
    });
    const unreadable = sourceWith({ manifest: "{" });
    await expect(unreadable.source.declaredFlags()).rejects.toThrow(
      "manifest is not JSON-compatible YAML",
    );
  });
});

describe("activations", () => {
  it("returns every flag.activated label the ledger holds, and asks the ledger for that kind only", async () => {
    const { ledger, source } = sourceWith({
      events: [{ label: "kb.health@vps" }, { label: "kb.health@local" }, {}],
    });
    expect(await source.activations()).toEqual(
      new Set(["kb.health@vps", "kb.health@local"]),
    );
    expect(ledger.list).toHaveBeenCalledWith({ kind: "flag.activated" });
  });
});

describe("liveRun", () => {
  it("is true only when the flag's proof in vps is a confirmed live run", async () => {
    const repo = {} as IdeaRepository;
    vi.mocked(IdeaRepository).mockImplementation(function () {
      return repo;
    } as unknown as typeof IdeaRepository);
    vi.mocked(findProof)
      .mockResolvedValueOnce({ idea: "12", path: "a", source: "live-run" })
      .mockResolvedValueOnce({ idea: "13", path: "b", source: "owner-waiver" })
      .mockResolvedValueOnce(undefined);
    const { source } = sourceWith({});
    expect(await source.liveRun("kb.health")).toBe(true);
    expect(await source.liveRun("kb.health")).toBe(false);
    expect(await source.liveRun("kb.health")).toBe(false);
    expect(findProof).toHaveBeenCalledWith(repo, "kb.health", "vps");
  });
});
