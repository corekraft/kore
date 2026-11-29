// The ADR reads behind flow ladder: the accepted decided-by ADR dates come from the ADR module, which the read calls, and the ADR text the lookup reads is preloaded into the tree. Every unit it calls is mocked here (ADR 0098), except the ADR file pattern, a constant; the runner is faked.
import { beforeEach, expect, it, vi } from "vitest";
import type { Capability, TreeDeps } from "../kb/index.js";
import { readDomainDocuments } from "../kb/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { readLadder } from "./flow-ladder-facts.js";
import { decidedByAdrs } from "./ladder-adrs.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("./ladder-adrs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-adrs.js")>()),
  decidedByAdrs: vi.fn(),
}));
vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));
vi.mock("./ladder-reads.js", () => ({ reopensOf: vi.fn(), closesOf: vi.fn() }));

const ROOT = "/repo";
const DOCUMENT = "docs/domains/knowledge/CAPABILITIES.md";
const ADR = "docs/decisions/0193-each-domain.md";
const ADR_TEXT = "---\nstatus: accepted\ndate: 2026-11-28\n---\n";
const ACCEPTED_AT = new Date("2026-11-28T00:00:00Z");

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });

/** A runner that answers the two calls the read makes: the tracked files and the repository name. Any other call fails the spec loudly. */
function runnerWith(listed: string): Runner {
  const answers: Record<string, RunResult> = {
    "git ls-files -z": ok(listed),
    "gh repo view --json nameWithOwner": ok(
      JSON.stringify({ nameWithOwner: "corekraft/kore" }),
    ),
  };
  return {
    run: vi.fn((command: string, args: readonly string[]) => {
      const key = `${command} ${args.join(" ")}`;
      return Promise.resolve(
        answers[key] ?? {
          code: 1,
          stdout: "",
          stderr: `unexpected call ${key}`,
        },
      );
    }),
  } as unknown as Runner;
}

const capability = (overrides: Partial<Capability> = {}): Capability => ({
  file: DOCUMENT,
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "decided",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [],
  line: 1,
  decidedBy: [193],
  environments: new Map(),
  ...overrides,
});

/** A command context with the root, the file system and the runner the reads use. */
function contextOf(runner: Runner, readFile = vi.fn()): CommandContext {
  return contextWith({
    root: vi.fn().mockResolvedValue(ROOT),
    runner,
    fs: { readFile },
  }) as CommandContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities: [capability()],
    problems: [],
  });
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list: vi.fn().mockResolvedValue({ events: [], skipped: 0 }) },
  } as unknown as Awaited<ReturnType<typeof openLedger>>);
  vi.mocked(verificationProofs).mockResolvedValue([]);
  vi.mocked(decidedByAdrs).mockResolvedValue(new Map());
});

it("gives the read the accepted ADR dates the ADR module returns, and prints no ADR problem", async () => {
  vi.mocked(decidedByAdrs).mockResolvedValue(new Map([[193, ACCEPTED_AT]]));

  const read = await readLadder(contextOf(runnerWith(`${DOCUMENT}\0`)));

  expect(read).toMatchObject({
    adrs: new Map([[193, ACCEPTED_AT]]),
    problems: [],
  });
});

it("hands the ADR module the documents, the file system, the root and the tree", async () => {
  const readFile = vi.fn();

  await readLadder(contextOf(runnerWith(`${DOCUMENT}\0`), readFile));

  expect(decidedByAdrs).toHaveBeenCalledWith(
    {
      charters: [],
      capabilities: [capability()],
      problems: [],
    },
    expect.objectContaining({ readFile }),
    ROOT,
    expect.objectContaining({
      files: expect.any(Function),
      read: expect.any(Function),
    }),
  );
});

it("preloads each ADR file into the tree, so the lookup can read a decided-by ADR's text", async () => {
  const readFile = vi.fn((_path: string) => Promise.resolve(ADR_TEXT));

  await readLadder(
    contextOf(runnerWith(`${DOCUMENT}\0${ADR}\0README.md\0`), readFile),
  );

  const tree = vi.mocked(decidedByAdrs).mock.calls[0]?.[3] as TreeDeps;
  expect(tree.read(ADR)).toBe(ADR_TEXT);
  expect(readFile).not.toHaveBeenCalledWith(`${ROOT}/README.md`);
});
