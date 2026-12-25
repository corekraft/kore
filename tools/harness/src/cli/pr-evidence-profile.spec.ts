import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeEvidence } from "../evidence/index.js";
import { evaluate } from "../hook/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  prEvidenceCommand,
  prEvidenceRun,
  writeEvidenceFor,
} from "./pr-evidence-command.js";
import { prNumber, repoOf } from "./judge-shared.js";
import type { RecordedOutcome } from "../outcome/index.js";
import { liveProofReaders } from "./outcome-provenance.js";

vi.mock("./pr-evidence-route.js");
vi.mock("./outcome-provenance.js", () => ({ liveProofReaders: vi.fn() }));
vi.mock("../evidence/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../evidence/index.js")>()),
  evidenceArguments: vi.fn(),
  noTestLine: vi.fn(),
  noTestsIn: vi.fn(() => []),
  reachesCluster: vi.fn(),
  writeEvidence: vi.fn(),
}));
vi.mock("../hook/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hook/index.js")>()),
  evaluate: vi.fn(),
  hostFacts: vi.fn(() =>
    Promise.resolve({ home: "/home/agent", verifiedBash: false }),
  ),
  terminalRoleFacts: vi.fn(() => Promise.resolve({})),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  findInventory: vi.fn(() => Promise.resolve({})),
  modeOf: vi.fn(() => "enforce"),
  denyRules: vi.fn(() => []),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const MERMAID = "graph TD\n  A --> B\n";
const OUTCOME: RecordedOutcome = {
  idea: "0004",
  path: "docs/ideas/0004-roll-back-in-order.md",
  result: "confirmed",
  kind: "verification",
  source: "live-run",
  flag: "gateway-rollback-order",
  environment: "kore-vps",
  evidence: "https://github.com/corekraft/kore/issues/2199#issuecomment-1",
  recorded: "2026-11-29",
  summary: "Live phase 4 rollback converged on kore-vps.",
};
const PROFILE = {
  name: "code",
  from: "shape:impl",
  diagram: true,
  proof: "tests",
} as const;

function fixture(
  runs: string[],
  options: Record<string, string | boolean> = {},
  tests: string[] = [],
  json = false,
) {
  const run = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  const readFile = vi.fn<(path: string) => Promise<string>>();
  readFile.mockResolvedValue(MERMAID);
  const stdout = vi.fn<(text: string) => void>();
  const context = {
    json,
    options,
    lists: { run: runs, test: tests },
    operand: "2192",
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile, hasGlobMatch: vi.fn(() => Promise.resolve(true)) },
      cwd: "/work",
      env: {},
      stdout,
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
  return { context, readFile, stdout };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prNumber).mockReturnValue(2192);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(evaluate).mockResolvedValue({ action: "allow" });
});

describe("pr evidence declares its flags, including --diagram", () => {
  it("declares --diagram and --args-json as string flags beside the repeatable --run and --test", () => {
    expect(prEvidenceCommand.options).toEqual({
      run: "list",
      test: "list",
      diagram: "string",
      "args-json": "string",
    });
  });
});

describe("pr evidence reads the --diagram file and hands it to the writer", () => {
  it("reads the file the writer names, and gives the writer a reader for it", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [],
      profile: PROFILE,
    });
    const { context, readFile } = fixture(["npm test"], {
      diagram: ".kore/diagram.mmd",
    });
    expect(await prEvidenceRun(context)).toBe(0);
    const input = vi.mocked(writeEvidence).mock.calls[0]?.[1];
    expect(input?.diagram?.path).toBe(".kore/diagram.mmd");
    expect(await input?.diagram?.read(".kore/diagram.mmd")).toBe(MERMAID);
    expect(readFile).toHaveBeenCalledWith(".kore/diagram.mmd");
  });

  it("hands the writer no diagram when no --diagram is given, leaving the writer to refuse or skip", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [],
      profile: PROFILE,
    });
    const { context } = fixture(["npm test"]);
    await prEvidenceRun(context);
    expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).not.toHaveProperty(
      "diagram",
    );
  });

  it("hands the writer no diagram when pr open writes the evidence, since pr open takes no --diagram", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [],
      profile: PROFILE,
    });
    const { context } = fixture(["npm test"]);
    await writeEvidenceFor(context, 2203, ["npm test"]);
    expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).not.toHaveProperty(
      "diagram",
    );
  });
});

describe("pr evidence prints the profile the section was written under", () => {
  it("names the profile and where it came from, beside the runs and the named tests", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      proof: {
        base: "fedcba9876543210fedcba9876543210fedcba98",
        applied: [],
        runs: [{ command: "t", code: 1, output: "x", verdict: "proves" }],
      },
      profile: PROFILE,
    });
    const { context, stdout } = fixture(["npm test"], {}, ["npx vitest run a"]);
    expect(await prEvidenceRun(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `Evidence written to PR #2192 for head ${HEAD.slice(0, 12)}, profile code (from shape:impl): 1 run(s), 0 failed, 1 test(s) at the merge base.\n`,
    );
  });

  it("puts the profile in the JSON output, with its name and where it came from", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [],
      profile: { ...PROFILE, name: "decision", from: "shape:decision" },
    });
    const { context, stdout } = fixture(["npm test"], {}, [], true);
    expect(await prEvidenceRun(context)).toBe(0);
    const [line] = stdout.mock.calls[0] ?? [""];
    expect(JSON.parse(line)).toMatchObject({
      profile: { name: "decision", from: "shape:decision" },
    });
  });
});

describe("pr evidence reads a live proof's outcome through the outcome domain, for the idea the PR names", () => {
  it("gives the writer the outcome reader over the root's ideas, which reads the idea the PR names", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [],
      profile: PROFILE,
    });
    const read = vi.fn(() => Promise.resolve(OUTCOME));
    vi.mocked(liveProofReaders).mockReturnValue({
      recordedOutcome: read,
      provenance: () => Promise.resolve(true),
    });
    const { context } = fixture(["npm test"]);
    await prEvidenceRun(context);
    expect(liveProofReaders).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      "/repo",
    );
    const input = vi.mocked(writeEvidence).mock.calls[0]?.[1];
    expect(await input?.recordedOutcome?.("4")).toBe(OUTCOME);
    expect(read).toHaveBeenCalledWith("4");
    expect(await input?.provenance?.()).toBe(true);
  });
});
