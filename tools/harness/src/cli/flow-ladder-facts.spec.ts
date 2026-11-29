// The reads behind flow ladder: the documents' text from the tracked files, each listed item's GitHub facts, the reverts on main, and each flag's proofs and activations. Every unit it calls is mocked here (ADR 0098); the runner is faked, so only the calls it would make reach the spec.
import { beforeEach, expect, it, vi } from "vitest";
import { readDomainDocuments, type Capability } from "../kb/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { readLadder } from "./flow-ladder-facts.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));
vi.mock("./ladder-reads.js", () => ({ reopensOf: vi.fn(), closesOf: vi.fn() }));
vi.mock("./ladder-adrs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-adrs.js")>()),
  decidedByAdrs: vi.fn(async () => ({ adrs: new Map(), problems: [] })),
}));

const ROOT = "/repo";
const DOCUMENT = "docs/domains/knowledge/CAPABILITIES.md";
const MERGE = "1111111111111111111111111111111111111111";
const SHA = "3333333333333333333333333333333333333333";
const REVERT_AT = "2026-12-05T09:00:00.000Z";
const DONE_AT = "2026-12-01T10:00:00.000Z";

/** A GitHub answer: the stdout of a successful gh call. */
const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });
/** A gh call that failed with this stderr. */
const failed = (stderr: string): RunResult => ({ code: 1, stdout: "", stderr });

/** A runner that answers each call by its command and arguments; any other call fails the spec loudly. */
function runnerWith(answers: Record<string, RunResult>): Runner {
  return {
    run: vi.fn((command: string, args: readonly string[]) => {
      const key = `${command} ${args.join(" ")}`;
      return Promise.resolve(answers[key] ?? failed(`unexpected call ${key}`));
    }),
  } as unknown as Runner;
}

const issue = (fields: Record<string, unknown>) =>
  JSON.stringify({ labels: [], state: "open", ...fields });
const label = (name: string) => ({ name });

/** The gh answers of a repository with the listed items: #2278 a merged implementation, the rest as named. */
const GITHUB = {
  "git ls-files -z": ok(`${DOCUMENT}\0`),
  "gh repo view --json nameWithOwner": ok(
    JSON.stringify({ nameWithOwner: "corekraft/kore" }),
  ),
  "gh api --method GET repos/corekraft/kore/issues/2278": ok(
    issue({
      labels: [label("shape:impl")],
      state: "closed",
      closed_at: DONE_AT,
      pull_request: {},
    }),
  ),
  "gh api --method GET repos/corekraft/kore/pulls/2278": ok(
    JSON.stringify({ merged_at: DONE_AT, merge_commit_sha: MERGE }),
  ),
  "gh api --method GET repos/corekraft/kore/issues/2343": ok(
    issue({
      labels: [label("shape:decision")],
      state: "closed",
      closed_at: DONE_AT,
    }),
  ),
  "gh api --method GET repos/corekraft/kore/issues/2400": ok(
    issue({ labels: [label("shape:decision")], state: "open" }),
  ),
  "gh api --method GET repos/corekraft/kore/issues/2401": ok(
    issue({
      labels: [label("shape:contract")],
      state: "closed",
      closed_at: DONE_AT,
      pull_request: {},
    }),
  ),
  "gh api --method GET repos/corekraft/kore/pulls/2401": ok(
    JSON.stringify({ merged_at: null, merge_commit_sha: null }),
  ),
  "gh api --method GET repos/corekraft/kore/issues/2402": ok(
    issue({
      labels: [label("shape:live-proof")],
      state: "closed",
      closed_at: DONE_AT,
    }),
  ),
};

const capability = (overrides: Partial<Capability> = {}): Capability => ({
  file: DOCUMENT,
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [2278, 2343, 2400, 2401, 2402],
  line: 1,
  decidedBy: [],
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

/** A ledger that lists the given events, and the skipped count it reports with them. */
function ledgerWith(events: Record<string, unknown>[], skipped = 0) {
  return { ledger: { list: vi.fn().mockResolvedValue({ events, skipped }) } };
}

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
});

it("reads each listed item's facts through gh: its role from its shape label, when it was done, and a pull request's merge commit", async () => {
  const runner = runnerWith(GITHUB);

  const read = await readLadder(contextOf(runner));

  expect(read).toMatchObject({
    items: new Map([
      [
        2278,
        {
          role: "implementation",
          doneAt: new Date(DONE_AT),
          mergeCommit: MERGE,
        },
      ],
      [2343, { role: "decision", doneAt: new Date(DONE_AT) }],
      [2400, { role: "decision", doneAt: undefined }],
      [2401, { role: "contract", doneAt: undefined }],
      [2402, { role: undefined, doneAt: new Date(DONE_AT) }],
    ]),
  });
});

it("reads the tree from git's tracked files, and the text of only the domain documents", async () => {
  const readFile = vi.fn((path: string) => Promise.resolve(`text of ${path}`));
  const runner = runnerWith({
    ...GITHUB,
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
  const runner = runnerWith({
    ...GITHUB,
    "git ls-files -z": ok(`${DOCUMENT}\0`),
  });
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

it("ties each revert on main to the commit it reverts, read from the commit message, and books when it landed", async () => {
  const runner = runnerWith({
    ...GITHUB,
    [`gh api --method GET repos/corekraft/kore/commits/${SHA}`]: ok(
      JSON.stringify({
        commit: {
          message: `Revert "feat: a change (#2278)"\n\nThis reverts commit ${MERGE}.`,
        },
      }),
    ),
  });
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([
      {
        kind: "main.revert",
        id: `github:main.revert:${SHA}`,
        occurredAt: REVERT_AT,
      },
    ]) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );

  const read = await readLadder(contextOf(runner));

  expect(read).toMatchObject({
    reverts: [{ reverted: MERGE, at: new Date(REVERT_AT) }],
  });
});

it("leaves out a revert whose commit message names no commit it reverts", async () => {
  const runner = runnerWith({
    ...GITHUB,
    [`gh api --method GET repos/corekraft/kore/commits/${SHA}`]: ok(
      JSON.stringify({ commit: { message: "Revert a change by hand" } }),
    ),
  });
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([
      {
        kind: "main.revert",
        id: `github:main.revert:${SHA}`,
        occurredAt: REVERT_AT,
      },
    ]) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );

  const read = await readLadder(contextOf(runner));

  expect(read).toMatchObject({ reverts: [] });
});

it("gives each flag its proofs, and each flag.activated record, keyed by flag and environment", async () => {
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([
      {
        kind: "flag.activated",
        label: "kb.health@kore-vps",
        occurredAt: REVERT_AT,
      },
    ]) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );
  vi.mocked(verificationProofs).mockResolvedValue([
    {
      idea: "#12",
      flag: "kb.health",
      environment: "kore-vps",
      at: new Date(DONE_AT),
    },
  ]);

  const read = await readLadder(contextOf(runnerWith(GITHUB)));

  expect(read).toMatchObject({
    proofs: new Map([
      ["kb.health", [{ environment: "kore-vps", at: new Date(DONE_AT) }]],
    ]),
    activations: new Map([
      ["kb.health", [{ environment: "kore-vps", at: new Date(REVERT_AT) }]],
    ]),
  });
});

it("returns the ledger's skipped line count with the read", async () => {
  vi.mocked(openLedger).mockResolvedValue(
    ledgerWith([], 2) as unknown as Awaited<ReturnType<typeof openLedger>>,
  );

  const read = await readLadder(contextOf(runnerWith(GITHUB)));

  expect(read).toMatchObject({ skipped: 2 });
});

it("returns the ledger's error without reading GitHub", async () => {
  vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });
  const run = vi.fn(() => Promise.resolve(ok("")));

  const read = await readLadder(contextOf({ run } as unknown as Runner));

  expect(read).toEqual({ error: "no ledger here" });
  expect(run).not.toHaveBeenCalled();
});

it("returns the proofs' error without reading GitHub", async () => {
  vi.mocked(verificationProofs).mockResolvedValue({
    error: "Cannot read the release chart lock",
  });
  const run = vi.fn(() => Promise.resolve(ok("")));

  const read = await readLadder(contextOf({ run } as unknown as Runner));

  expect(read).toEqual({ error: "Cannot read the release chart lock" });
  expect(run).not.toHaveBeenCalled();
});

it("names the item and the fix when gh cannot read a listed issue", async () => {
  const runner = runnerWith({
    ...GITHUB,
    "gh api --method GET repos/corekraft/kore/issues/2343": failed("HTTP 500"),
  });

  const read = await readLadder(contextOf(runner));

  expect(read).toEqual({
    error:
      "gh could not read issue #2343: HTTP 500. Check `gh auth status`, then rerun.",
  });
});

it.each([
  [
    "keeps gh's reason and the auth hint when gh is not logged in",
    failed("  To get started with GitHub CLI, please run:  gh auth login\n"),
    "gh could not tell which repository this is: To get started with GitHub CLI, please run:  gh auth login. Check `gh auth status` and run it inside the repository, then rerun.",
  ],
  [
    "calls an answer with no repository name unreadable",
    ok("{}"),
    "gh returned an unreadable answer for the repository name; rerun the command.",
  ],
])("%s", async (_name, view, error) => {
  const runner = runnerWith({
    "git ls-files -z": ok(""),
    "gh repo view --json nameWithOwner": view,
  });

  await expect(readLadder(contextOf(runner))).resolves.toEqual({ error });
});
