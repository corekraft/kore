// The capability status through the command table, with a fake runner for git and gh, a fake tree and fake ledger activations: the statuses it writes follow the evidence, local evidence never yields proven or live, and a second run writes nothing (ADR 0193, ADR 0188, #2281). Only the ledger opener and the idea-record proof lookup are mocked.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, describe, expect, it, vi } from "vitest";
import { findProof } from "../../src/flag/index.js";
import type { CliDeps, Runner, RunResult } from "../../src/runtime/index.js";
import { run } from "../../src/cli/index.js";
// oxlint-disable-next-line no-restricted-imports -- the cli barrel exports only run, and this spec mocks the ledger opener the status command calls (#2281)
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

/** The document: kb-check is decided by ADR 193 and built by its flag; kb-links has no flag and is decided by a closed decision. */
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

/** The repository as git lists it: a decided ADR, the flag manifest, and one domain's capabilities. */
const FILES: Record<string, string> = {
  "docs/decisions/0193-each-domain.md":
    "---\nstatus: accepted\nsummary: x\n---\n\n# ADR 0193\n",
  "infra/catalog/flags.yaml":
    '{"flags":[{"name":"kb.health","kind":"feature","applies":["local","vps"]}]}',
  [CAPABILITIES]: DOCUMENT,
};

/** The forge: a closed decision, and implementations closed by merged pull requests. */
const ISSUES: Record<number, unknown> = {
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

const reply = (value: unknown) =>
  Promise.resolve(
    value === undefined
      ? { code: 1, stdout: "", stderr: "not found" }
      : { code: 0, stdout: JSON.stringify(value), stderr: "" },
  );

/** A runner that lists the given tree for git and answers gh from the forge table. */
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
        const number = Number(args[2]);
        if (args[0] === "issue") {
          return reply(ISSUES[number]);
        }
        return reply({ mergedAt: MERGED.has(number) ? "2026-11-28" : null });
      },
    ),
  };
}

/** The deps the dispatcher needs, with a fake file system that records each write into the files it reads. */
function depsOf(files: Record<string, string>, runner: Runner) {
  const writes: Array<{ path: string; text: string }> = [];
  const out: string[] = [];
  const err: string[] = [];
  const relative = (path: string) => path.replace("/repo/", "");
  const deps = {
    runner,
    clock: {
      now: () => new Date("2026-11-29T00:00:00Z"),
      sleep: () => Promise.resolve(),
    },
    fs: {
      readFile: vi.fn((path: string) => {
        const text = files[relative(path)];
        return text === undefined
          ? Promise.reject(
              Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
            )
          : Promise.resolve(text);
      }),
      writeFile: vi.fn((path: string, text: string) => {
        writes.push({ path, text });
        files[relative(path)] = text;
        return Promise.resolve();
      }),
      // The ADR lookup lists the decision folders: a folder is any path prefix of a file.
      isDirectory: vi.fn((path: string) =>
        Promise.resolve(
          Object.keys(files).some((file) =>
            file.startsWith(`${relative(path)}/`),
          ),
        ),
      ),
      readdir: vi.fn((path: string) => {
        const prefix = `${relative(path)}/`;
        const names = Object.keys(files)
          .filter((file) => file.startsWith(prefix))
          .map((file) => file.slice(prefix.length).split("/")[0] ?? "");
        return Promise.resolve([...new Set(names)]);
      }),
    },
    root: () => Promise.resolve("/repo"),
    ids: { next: () => "id-1" },
    env: {},
    cwd: "/repo",
    stdin: () => Promise.resolve(""),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  return {
    deps,
    writes,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

/** The ledger holding the given flag.activated labels, such as kb.health@vps. */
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

  it("reads live when vps holds an activation and a confirmed live run, so --check fails on the difference", async () => {
    ledgerWith(["kb.health@vps"]);
    vi.mocked(findProof).mockResolvedValue({
      idea: "12",
      path: "ideas/12.md",
      source: "live-run",
    });
    const { deps, err } = depsOf({ ...FILES }, runnerOf());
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
        'status: "built", flag: none',
      ),
    );
    const second = depsOf(files, runnerOf());
    expect(await run(["capability", "status", "--write"], second.deps)).toBe(0);
    expect(second.writes).toEqual([]);
  });

  it("refuses every mode, naming the capability, when its decision is not evidenced, and writes nothing", async () => {
    ledgerWith([]);
    const undecided = DOCUMENT.replace("decided-by: [193]", "decided-by: []");
    for (const argv of [
      ["capability", "status"],
      ["capability", "status", "--check"],
      ["capability", "status", "--write"],
    ]) {
      const { deps, writes, err } = depsOf(
        { ...FILES, [CAPABILITIES]: undecided },
        runnerOf(),
      );
      expect(await run(argv, deps)).toBe(1);
      expect(err()).toContain("capability kb-check has no decided evidence");
      expect(writes).toEqual([]);
    }
  });
});

describe("decided-by ADRs through the command table", () => {
  it("resolves a decided-by ADR that has moved into its domain's decisions folder", async () => {
    ledgerWith([]);
    const { "docs/decisions/0193-each-domain.md": adr, ...rest } = FILES;
    const files = {
      ...rest,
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
