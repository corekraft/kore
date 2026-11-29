// The ADR reads behind flow ladder: each decided-by ADR's status and accept date through the capability domain's lookup, the ADR text the lookup reads from the tree, and the problems it names. Every unit it calls is mocked here (ADR 0098); the runner is faked.
import { beforeEach, expect, it, vi } from "vitest";
import { decidedByStatuses } from "../capability/index.js";
import type { Capability } from "../kb/index.js";
import { readDomainDocuments } from "../kb/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { readLadder } from "./flow-ladder-facts.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../capability/index.js", () => ({ decidedByStatuses: vi.fn() }));
vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));
vi.mock("./ladder-reads.js", () => ({ reopensOf: vi.fn(), closesOf: vi.fn() }));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const DOCUMENT = "docs/domains/knowledge/CAPABILITIES.md";
const ADR = "docs/decisions/0193-each-domain.md";
const ADR_TEXT = "---\nstatus: accepted\ndate: 2026-11-28\n---\n";
const ACCEPTED_AT = new Date("2026-11-28T00:00:00Z");
const SUPERSEDED_AT = new Date("2026-11-20T00:00:00Z");

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });

/** A runner that answers the two calls the ADR reads make: the tracked files and the repository name. Any other call fails the spec loudly. */
function runnerWith(listed: string): Runner {
  const answers: Record<string, RunResult> = {
    "git ls-files -z": ok(listed),
    "gh repo view --json nameWithOwner": ok(
      JSON.stringify({ nameWithOwner: REPO }),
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
function contextOf(runner: Runner, readFile = vi.fn()) {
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
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map(),
    dates: new Map(),
    problems: [],
  });
});

it("gives the ladder the accept date of each decided-by ADR that is accepted, and no other", async () => {
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities: [capability({ decidedBy: [193, 190] })],
    problems: [],
  });
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map([
      [193, "accepted"],
      [190, "superseded"],
    ]),
    dates: new Map([
      [193, ACCEPTED_AT],
      [190, SUPERSEDED_AT],
    ]),
    problems: [],
  });

  const read = await readLadder(contextOf(runnerWith(`${DOCUMENT}\0`)));

  expect(read).toMatchObject({ adrs: new Map([[193, ACCEPTED_AT]]) });
});

it("resolves the decided-by ADRs of every capability through the lookup, reading each ADR's text from the tree", async () => {
  const readFile = vi.fn((_path: string) => Promise.resolve(ADR_TEXT));
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map([[193, "accepted"]]),
    dates: new Map([[193, ACCEPTED_AT]]),
    problems: [],
  });

  await readLadder(
    contextOf(runnerWith(`${DOCUMENT}\0${ADR}\0README.md\0`), readFile),
  );

  const [listed, deps] = vi.mocked(decidedByStatuses).mock.calls[0] ?? [];
  expect(listed).toEqual([capability({ decidedBy: [193] })]);
  expect(deps?.root).toBe(ROOT);
  expect(deps?.read(ADR)).toBe(ADR_TEXT);
  expect(readFile).not.toHaveBeenCalledWith(`${ROOT}/README.md`);
});

it("adds each problem the lookup names to the problems the read returns, so a decided-by number that names no ADR is printed", async () => {
  const problem = {
    file: DOCUMENT,
    line: 1,
    message:
      "capability kb-check decided-by names ADR 999, which does not exist",
    fix: "name an ADR that exists, or remove it",
  };
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map(),
    dates: new Map(),
    problems: [problem],
  });

  const read = await readLadder(contextOf(runnerWith(`${DOCUMENT}\0`)));

  expect(read).toMatchObject({ adrs: new Map(), problems: [problem] });
});
