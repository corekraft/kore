import { beforeEach, expect, it, vi } from "vitest";
import { readDomainDocuments, type Capability } from "../kb/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { DONE_AT, ok, runnerWith } from "./flow-ladder-facts-support.js";
import { readLadder } from "./flow-ladder-facts.js";
import {
  LadderReadError,
  readItems,
  readReverts,
  repoOf,
} from "./flow-ladder-github.js";
import { activationsOf, closesOf, reopensOf } from "./ladder-reads.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));
vi.mock("./flow-ladder-github.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flow-ladder-github.js")>()),
  repoOf: vi.fn(),
  readItems: vi.fn(),
  readReverts: vi.fn(),
}));
vi.mock("./ladder-reads.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-reads.js")>()),
  reopensOf: vi.fn(),
  closesOf: vi.fn(),
  activationsOf: vi.fn(),
}));
vi.mock("./ladder-adrs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-adrs.js")>()),
  decidedByAdrs: vi.fn(async () => new Map()),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const DOCUMENT = "docs/domains/knowledge/CAPABILITIES.md";
const NUMBERS = [2278, 2343, 2400, 2401, 2402];
const REVERT_AT = "2026-12-05T09:00:00.000Z";

const capability = (overrides: Partial<Capability> = {}): Capability => ({
  file: DOCUMENT,
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: NUMBERS,
  line: 1,
  decidedBy: [],
  environments: new Map(),
  ...overrides,
});

function contextOf(runner: Runner, readFile = vi.fn()) {
  return contextWith({
    root: vi.fn().mockResolvedValue(ROOT),
    runner,
    fs: { readFile },
  }) as CommandContext;
}

function ledgerWith(events: Record<string, unknown>[], skipped = 0) {
  return { ledger: { list: vi.fn().mockResolvedValue({ events, skipped }) } };
}

const GIT = { "git ls-files -z": ok(`${DOCUMENT}\0`) };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities: [capability()],
    problems: [],
  });
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([]) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );
  vi.mocked(verificationProofs).mockResolvedValue([]);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(readItems).mockResolvedValue(new Map());
  vi.mocked(readReverts).mockResolvedValue([]);
  vi.mocked(activationsOf).mockReturnValue(new Map());
});

it("reads the listed items of the capabilities through the item read, and returns the facts it reads", async () => {
  const items = new Map([
    [2278, { role: "implementation" as const, doneAt: new Date(DONE_AT) }],
  ]);
  vi.mocked(readItems).mockResolvedValue(items);
  const runner = runnerWith(GIT);

  const read = await readLadder(contextOf(runner));

  expect(readItems).toHaveBeenCalledWith(runner, REPO, NUMBERS);
  expect(read).toMatchObject({ items });
});

it("reads the tree from git's tracked files, and the text of only the domain documents", async () => {
  const readFile = vi.fn((path: string) => Promise.resolve(`text of ${path}`));
  const runner = runnerWith({
    "git ls-files -z": ok(`${DOCUMENT}\0README.md\0`),
  });

  await readLadder(contextOf(runner, readFile));

  expect(readDomainDocuments).toHaveBeenCalledTimes(1);
  const tree = vi.mocked(readDomainDocuments).mock.calls[0]?.[0];
  expect(tree?.files()).toEqual([DOCUMENT, "README.md"]);
  expect(tree?.read(DOCUMENT)).toBe(`text of ${ROOT}/${DOCUMENT}`);
  expect(tree?.read("README.md")).toBeNull();
  expect(readFile).toHaveBeenCalledTimes(1);
  expect(readFile).toHaveBeenCalledWith(`${ROOT}/${DOCUMENT}`);
});

it("reads a document git lists but the disk lacks as absent, and rethrows any other read failure", async () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
  const runner = runnerWith(GIT);
  await readLadder(
    contextOf(
      runner,
      vi.fn(() => Promise.reject(missing)),
    ),
  );
  const tree = vi.mocked(readDomainDocuments).mock.calls[0]?.[0];
  expect(tree?.read(DOCUMENT)).toBeNull();

  const denied = Object.assign(new Error("permission denied"), {
    code: "EACCES",
  });
  await expect(
    readLadder(
      contextOf(
        runner,
        vi.fn(() => Promise.reject(denied)),
      ),
    ),
  ).rejects.toThrow("permission denied");
});

it("hands the ledger's main.revert events to the revert read, and returns the reverts it reads", async () => {
  const event = {
    kind: "main.revert",
    id: "github:main.revert:3333",
    occurredAt: REVERT_AT,
  };
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([event]) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );
  const reverts = [{ reverted: "1111", at: new Date(REVERT_AT) }];
  vi.mocked(readReverts).mockResolvedValue(reverts);
  const runner = runnerWith(GIT);

  const read = await readLadder(contextOf(runner));

  expect(readReverts).toHaveBeenCalledWith(runner, ROOT, REPO, [event]);
  expect(read).toMatchObject({ reverts });
});

it("gives each flag its proofs, and the activations the ledger reader reads, keyed by flag and environment", async () => {
  const events = [
    {
      kind: "flag.activated",
      label: "kb.health@kore-vps",
      occurredAt: REVERT_AT,
    },
  ];
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith(events) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );
  const activations = new Map([
    ["kb.health", [{ environment: "kore-vps", at: new Date(REVERT_AT) }]],
  ]);
  vi.mocked(activationsOf).mockReturnValue(activations);
  vi.mocked(verificationProofs).mockResolvedValue([
    {
      idea: "#12",
      flag: "kb.health",
      environment: "kore-vps",
      at: new Date(DONE_AT),
    },
  ]);

  const read = await readLadder(contextOf(runnerWith(GIT)));

  expect(activationsOf).toHaveBeenCalledWith(events);
  expect(read).toMatchObject({
    proofs: new Map([
      ["kb.health", [{ environment: "kore-vps", at: new Date(DONE_AT) }]],
    ]),
    activations,
  });
});

it("gives the reopens and first closes of the listed items from the ledger's events", async () => {
  const events = [{ kind: "issue.reopened" }];
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith(events) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );
  const listed = new Set(NUMBERS);

  await readLadder(contextOf(runnerWith(GIT)));

  expect(reopensOf).toHaveBeenCalledWith(events, listed);
  expect(closesOf).toHaveBeenCalledWith(events, listed);
});

it("returns the ledger's skipped line count with the read", async () => {
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([], 2) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );

  const read = await readLadder(contextOf(runnerWith(GIT)));

  expect(read).toMatchObject({ skipped: 2 });
});

it("returns the ledger's error without reading GitHub", async () => {
  vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });
  const run = vi.fn(() => Promise.resolve(ok("")));

  const read = await readLadder(contextOf({ run } as unknown as Runner));

  expect(read).toEqual({ error: "no ledger here" });
  expect(run).not.toHaveBeenCalled();
  expect(repoOf).not.toHaveBeenCalled();
});

it("returns the proofs' error without reading GitHub", async () => {
  vi.mocked(verificationProofs).mockResolvedValue({
    error: "Cannot read the release chart lock",
  });
  const run = vi.fn(() => Promise.resolve(ok("")));

  const read = await readLadder(contextOf({ run } as unknown as Runner));

  expect(read).toEqual({ error: "Cannot read the release chart lock" });
  expect(run).not.toHaveBeenCalled();
  expect(repoOf).not.toHaveBeenCalled();
});

it("returns the item read's refusal, naming the item and the fix", async () => {
  vi.mocked(readItems).mockRejectedValue(
    new LadderReadError(
      "gh the listed items starting at #2278 failed: HTTP 500. Is gh installed and logged in (gh auth status)?",
    ),
  );

  const read = await readLadder(contextOf(runnerWith(GIT)));

  expect(read).toEqual({
    error:
      "gh the listed items starting at #2278 failed: HTTP 500. Is gh installed and logged in (gh auth status)?",
  });
});

it("returns the repository read's refusal, and reads no item", async () => {
  vi.mocked(repoOf).mockRejectedValue(
    new LadderReadError(
      "gh could not tell which repository this is: no output. Check `gh auth status` and run it inside the repository, then rerun.",
    ),
  );

  const read = await readLadder(contextOf(runnerWith(GIT)));

  expect(read).toEqual({
    error:
      "gh could not tell which repository this is: no output. Check `gh auth status` and run it inside the repository, then rerun.",
  });
  expect(readItems).not.toHaveBeenCalled();
});
