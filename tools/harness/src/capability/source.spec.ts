import { beforeEach, describe, expect, it, vi } from "vitest";
import { findProof, parseManifest, FlagError } from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { TreeDeps } from "../kb/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import { batchedIssues } from "./batched-issues.js";
import { evidenceSource } from "./source.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  findProof: vi.fn(),
  parseManifest: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./batched-issues.js", () => ({ batchedIssues: vi.fn() }));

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
  it("reads the items through the batched reader, with this checkout's runner and root", async () => {
    const runner: Runner = {
      run: () => Promise.resolve({ code: 0, stdout: "", stderr: "" }),
    };
    const answer = new Map([
      [2278, { closed: false, completed: false, labels: [], pullRequests: [] }],
    ]);
    vi.mocked(batchedIssues).mockResolvedValue(answer);
    const { source } = sourceWith({ runner });
    expect(await source.issues([2278])).toBe(answer);
    expect(batchedIssues).toHaveBeenCalledWith(runner, ROOT, [2278]);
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
