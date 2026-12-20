import { beforeEach, describe, expect, it, vi } from "vitest";
import { findProof } from "../../src/flag/index.js";
import type { CliDeps, Runner, RunResult } from "../../src/runtime/index.js";
import { run } from "../../src/cli/index.js";
import { MemoryFileSystem } from "../../src/testing/index.js";
import { openLedger } from "../../src/cli/ledger-commands.js";

vi.mock("../../src/flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/flag/index.js")>()),
  findProof: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../../src/cli/ledger-commands.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/cli/ledger-commands.js")
  >()),
  openLedger: vi.fn(),
}));

const CAPABILITIES = "docs/domains/knowledge/CAPABILITIES.md";
const RECORDS = "infra/activations.yaml";
const ACTIVATION = JSON.stringify({
  activations: [
    {
      flag: "kb.health",
      environment: "vps",
      activatedAt: "2026-11-29T00:00:00.000Z",
      proof: "12",
    },
  ],
});

const DOCUMENT = [
  "---",
  "status: active",
  "summary: Knowledge health",
  "last-verified: 2026-11-29",
  "capabilities: [",
  '  { id: "kb-check", title: "Knowledge health check", status: "built", flag: "kb.health", products: ["kore-local"], items: [2278], decided-by: [193], environments: {} },',
  '  { id: "kb-links", title: "Link check", status: "decided", flag: none, flag-reason: "no-behaviour-change", products: ["kore-local"], items: [2270, 2279], decided-by: [], environments: {} },',
  "]",
  "---",
  "",
  "# Knowledge",
  "",
].join("\n");

const FILES: Record<string, string> = {
  "docs/decisions/0193-each-domain.md":
    "---\nstatus: accepted\nsummary: x\n---\n\n# ADR 0193\n",
  "docs/decisions/classification.yaml":
    '{"0193": {"home": "platform", "why": "Each domain keeps its own ADRs."}}',
  "infra/catalog/flags.yaml":
    '{"flags":[{"name":"kb.health","kind":"feature","applies":["local","vps"]}]}',
  [CAPABILITIES]: DOCUMENT,
};

interface FakeIssue {
  state: string;
  stateReason: string;
  labels: Array<{ name: string }>;
  closedByPullRequestsReferences: Array<{ number: number }>;
}

const ISSUES: Record<number, FakeIssue> = {
  2270: {
    state: "CLOSED",
    stateReason: "COMPLETED",
    labels: [{ name: "shape:decision" }],
    closedByPullRequestsReferences: [],
  },
  2278: {
    state: "CLOSED",
    stateReason: "COMPLETED",
    labels: [{ name: "shape:impl" }],
    closedByPullRequestsReferences: [{ number: 2300 }],
  },
  2279: {
    state: "CLOSED",
    stateReason: "COMPLETED",
    labels: [{ name: "shape:impl" }],
    closedByPullRequestsReferences: [{ number: 2301 }],
  },
};
const MERGED = new Set([2300, 2301]);

function graphqlAnswer(query: string): RunResult {
  const repository: Record<string, unknown> = {};
  const errors: Array<{ type: string; message: string }> = [];
  for (const [, index, text] of query.matchAll(
    /item(\d+): issue\(number: (\d+)\)/g,
  )) {
    const number = Number(text);
    const issue = ISSUES[number];
    if (issue === undefined) {
      repository[`item${index}`] = null;
      errors.push({
        type: "NOT_FOUND",
        message: `Could not resolve to an Issue with the number of ${number}.`,
      });
      continue;
    }
    repository[`item${index}`] = {
      state: issue.state,
      stateReason: issue.stateReason,
      labels: { nodes: issue.labels },
      closedByPullRequestsReferences: {
        nodes: issue.closedByPullRequestsReferences.map((pull) => ({
          number: pull.number,
          mergedAt: MERGED.has(pull.number) ? "2026-11-28" : null,
        })),
      },
    };
  }
  const body =
    errors.length > 0
      ? { data: { repository }, errors }
      : { data: { repository } };
  return {
    code: errors.length > 0 ? 1 : 0,
    stdout: JSON.stringify(body),
    stderr: "",
  };
}

function runnerOf(listed: Record<string, string> = FILES): Runner {
  return {
    run: vi.fn(
      (command: string, args: readonly string[]): Promise<RunResult> => {
        if (command === "git") {
          return Promise.resolve({
            code: 0,
            stdout: Object.keys(listed).join("\0"),
            stderr: "",
          });
        }
        return Promise.resolve(graphqlAnswer(String(args.at(-1))));
      },
    ),
  };
}

class RepositoryFs extends MemoryFileSystem {
  readonly writes: Array<{ path: string; text: string }> = [];
  readonly tree: Record<string, string>;

  constructor(tree: Record<string, string>) {
    super();
    this.tree = tree;
    for (const [path, text] of Object.entries(tree)) {
      this.files.set(`/repo/${path}`, text);
    }
  }

  override writeFile(path: string, text: string): Promise<void> {
    this.writes.push({ path, text });
    this.tree[path.replace("/repo/", "")] = text;
    return super.writeFile(path, text);
  }

  override async readdir(path: string): Promise<string[]> {
    return [...new Set(await super.readdir(path))];
  }
}

function depsOf(files: Record<string, string>, runner: Runner) {
  const out: string[] = [];
  const err: string[] = [];
  const fs = new RepositoryFs(files);
  const deps: CliDeps = {
    runner,
    clock: {
      now: () => new Date("2026-11-29T00:00:00Z"),
      sleep: () => Promise.resolve(),
    },
    fs,
    root: () => Promise.resolve("/repo"),
    ids: { next: () => "id-1" },
    env: {},
    cwd: "/repo",
    stdin: () => Promise.resolve(""),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  };
  return {
    deps,
    writes: fs.writes,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

function ledgerWith(labels: string[]) {
  vi.mocked(openLedger).mockResolvedValue({
    ledger: {
      list: vi.fn(() =>
        Promise.resolve({ events: labels.map((label) => ({ label })) }),
      ),
    } as never,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findProof).mockResolvedValue(undefined);
});

describe("evidence through the command table", () => {
  it("reads each capability's status from its evidence and changes nothing in read-only mode", async () => {
    ledgerWith([]);
    const { deps, writes, out } = depsOf({ ...FILES }, runnerOf());
    expect(await run(["capability", "status"], deps)).toBe(0);
    expect(out()).toContain("knowledge/kb-check: built\n");
    expect(out()).toContain("knowledge/kb-links: decided -> built\n");
    expect(writes).toEqual([]);
  });

  it("never reaches proven or live from a local activation alone", async () => {
    ledgerWith(["kb.health@local"]);
    const { deps, out } = depsOf({ ...FILES }, runnerOf());
    await run(["capability", "status"], deps);
    expect(out()).toContain("knowledge/kb-check: built\n");
    expect(out()).not.toMatch(/proven|live/);
  });

  it("reads live when vps holds an activation in the records file and a confirmed live run, so --check fails on the difference", async () => {
    ledgerWith([]);
    vi.mocked(findProof).mockResolvedValue({
      idea: "12",
      path: "ideas/12.md",
      source: "live-run",
    });
    const files = { ...FILES, [RECORDS]: ACTIVATION };
    const { deps, err } = depsOf(files, runnerOf(files));
    expect(await run(["capability", "status", "--check"], deps)).toBe(1);
    expect(err()).toContain("knowledge/kb-check: built -> live\n");
  });

  it("rewrites only the differing status token with --write, and a second run writes nothing", async () => {
    ledgerWith([]);
    const files = { ...FILES };
    const first = depsOf(files, runnerOf());
    expect(await run(["capability", "status", "--write"], first.deps)).toBe(0);
    expect(first.writes).toHaveLength(1);
    expect(first.writes[0]?.text).toBe(
      DOCUMENT.replace(
        'status: "decided", flag: none',
        'status: "built-dark", flag: none',
      ),
    );
    const second = depsOf(files, runnerOf());
    expect(await run(["capability", "status", "--write"], second.deps)).toBe(0);
    expect(second.writes).toEqual([]);
  });

  it("holds a capability that no decision has settled yet as decided, with no refusal, and --write records it as decided", async () => {
    ledgerWith([]);
    const undecided = DOCUMENT.replace("decided-by: [193]", "decided-by: []");
    const read = depsOf({ ...FILES, [CAPABILITIES]: undecided }, runnerOf());
    expect(await run(["capability", "status"], read.deps)).toBe(0);
    expect(read.err()).not.toContain("has no decided evidence");
    const write = depsOf({ ...FILES, [CAPABILITIES]: undecided }, runnerOf());
    expect(await run(["capability", "status", "--write"], write.deps)).toBe(0);
    expect(write.writes).toHaveLength(1);
    expect(write.writes[0]?.text).toContain(
      'id: "kb-check", title: "Knowledge health check", status: "decided"',
    );
  });
});

describe("decided-by ADRs through the command table", () => {
  it("resolves a decided-by ADR that has moved into its domain's decisions folder", async () => {
    ledgerWith([]);
    const { "docs/decisions/0193-each-domain.md": adr, ...rest } = FILES;
    const files = {
      ...rest,
      "docs/decisions/classification.yaml":
        '{"0193": {"home": "knowledge", "why": "Each domain keeps its own ADRs."}}',
      "docs/domains/knowledge/decisions/0193-each-domain.md": adr ?? "",
    };
    const { deps, out } = depsOf(files, runnerOf(files));
    expect(await run(["capability", "status"], deps)).toBe(0);
    expect(out()).toContain("knowledge/kb-check: built\n");
  });

  it("refuses every mode, naming the capability and the number, when a decided-by ADR does not exist, and writes nothing", async () => {
    ledgerWith([]);
    const missing = DOCUMENT.replace("decided-by: [193]", "decided-by: [999]");
    for (const argv of [
      ["capability", "status"],
      ["capability", "status", "--check"],
      ["capability", "status", "--write"],
    ]) {
      const { deps, writes, err } = depsOf(
        { ...FILES, [CAPABILITIES]: missing },
        runnerOf(),
      );
      expect(await run(argv, deps)).toBe(1);
      expect(err()).toContain(
        "capability kb-check decided-by names ADR 999, which does not exist",
      );
      expect(writes).toEqual([]);
    }
  });
});

describe("the ledger is not evidence of an activation", () => {
  it("reads only proven when the activation is in the ledger alone, since the records file is what counts", async () => {
    ledgerWith(["kb.health@vps"]);
    vi.mocked(findProof).mockResolvedValue({
      idea: "12",
      path: "ideas/12.md",
      source: "live-run",
    });
    const { deps, err } = depsOf({ ...FILES }, runnerOf());
    expect(await run(["capability", "status", "--check"], deps)).toBe(1);
    expect(err()).toContain("knowledge/kb-check: built -> proven\n");
  });
});
