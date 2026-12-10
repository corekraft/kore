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

function answering(answer: {
  code?: number;
  stdout?: string;
  stderr?: string;
}): Runner {
  return {
    run: vi.fn(() =>
      Promise.resolve({
        code: answer.code ?? 0,
        stdout: answer.stdout ?? "",
        stderr: answer.stderr ?? "",
      }),
    ),
  } as unknown as Runner;
}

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

describe("issues", () => {
  it("reads every item in one batched gh api graphql query, with each item's state, reason, labels and closing pull requests", async () => {
    const run = vi.fn(() =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            repository: {
              item0: {
                state: "CLOSED",
                stateReason: "COMPLETED",
                labels: { nodes: [{ name: "shape:impl" }] },
                closedByPullRequestsReferences: {
                  nodes: [{ number: 2300, mergedAt: "2026-11-28T10:00:00Z" }],
                },
              },
              item1: {
                state: "OPEN",
                stateReason: null,
                labels: { nodes: [] },
                closedByPullRequestsReferences: {
                  nodes: [{ number: 2301, mergedAt: null }],
                },
              },
            },
          },
        }),
        stderr: "",
      }),
    );
    const { source } = sourceWith({ runner: { run } as unknown as Runner });
    const records = await source.issues([2278, 2279]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(records).toEqual(
      new Map([
        [
          2278,
          {
            closed: true,
            completed: true,
            labels: ["shape:impl"],
            pullRequests: [{ number: 2300, merged: true }],
          },
        ],
        [
          2279,
          {
            closed: false,
            completed: false,
            labels: [],
            pullRequests: [{ number: 2301, merged: false }],
          },
        ],
      ]),
    );
    const [command, args] = run.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe("gh");
    expect(args).toEqual(
      expect.arrayContaining([
        "api",
        "graphql",
        "owner={owner}",
        "name={repo}",
      ]),
    );
    expect(args.join(" ")).toContain("issue(number: 2278)");
    expect(args.join(" ")).toContain("issue(number: 2279)");
  });
});

describe("issues, for reopened and unnamed items", () => {
  it("never reads a reopened item as closed, even when a pull request that merged closed it earlier", async () => {
    const { source } = sourceWith({
      runner: answering({
        stdout: JSON.stringify({
          data: {
            repository: {
              item0: {
                state: "OPEN",
                stateReason: "REOPENED",
                labels: { nodes: [] },
                closedByPullRequestsReferences: {
                  nodes: [{ number: 2300, mergedAt: "2026-11-28T10:00:00Z" }],
                },
              },
            },
          },
        }),
      }),
    });
    expect(await source.issues([2278])).toEqual(
      new Map([
        [
          2278,
          {
            closed: false,
            completed: false,
            labels: [],
            pullRequests: [{ number: 2300, merged: true }],
          },
        ],
      ]),
    );
  });

  it("makes no query when no capability names an item", async () => {
    const run = vi.fn(() =>
      Promise.resolve({ code: 0, stdout: "", stderr: "" }),
    );
    const { source } = sourceWith({ runner: { run } as unknown as Runner });
    expect(await source.issues([])).toEqual(new Map());
    expect(run).not.toHaveBeenCalled();
  });
});

describe("issues, when GitHub cannot answer", () => {
  it("names the batched query and gh's own error when it fails, and never guesses a state", async () => {
    const { source } = sourceWith({
      runner: answering({ code: 1, stderr: "not found" }),
    });
    await expect(source.issues([2278])).rejects.toThrow(
      "gh api graphql for the capability items failed: not found",
    );
  });

  it("names the fix when gh fails with no token: GH_TOKEN in CI, or gh auth login on a laptop (#2282)", async () => {
    const { source } = sourceWith({
      runner: answering({ code: 1, stderr: "HTTP 401" }),
    });
    await expect(source.issues([2278])).rejects.toThrow(
      "gh api graphql for the capability items failed: HTTP 401. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.",
    );
  });
});

describe("issues, when the answer cannot be read", () => {
  it("names the item GitHub could not read, so the reader knows what to check", async () => {
    const { source } = sourceWith({
      runner: answering({
        code: 1,
        stdout: JSON.stringify({
          data: { repository: { item0: null } },
          errors: [
            {
              type: "NOT_FOUND",
              message: "Could not resolve to an Issue with the number of 9999.",
            },
          ],
        }),
      }),
    });
    await expect(source.issues([9999])).rejects.toThrow(
      "gh api graphql for the capability items could not read every item: Could not resolve to an Issue with the number of 9999. Check that each capability item is an issue of this repository, then rerun.",
    );
  });

  it("names the version check when gh prints no JSON, so the reader knows the next step", async () => {
    const { source } = sourceWith({
      runner: answering({ stdout: "not json" }),
    });
    await expect(source.issues([2278])).rejects.toThrow(
      "gh api graphql for the capability items did not print JSON. Check gh --version for a release that changed its output, check gh auth status, then rerun.",
    );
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
