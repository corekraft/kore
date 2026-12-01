import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "../kb/index.js";
import { Ledger } from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { CommandError, mainRoot } from "../runtime/index.js";
import { capabilityStatus, type StatusRow } from "./command.js";
import { evidenceSource } from "./source.js";
import { capabilityCheck } from "./check.js";

vi.mock("./command.js", () => ({ capabilityStatus: vi.fn() }));
vi.mock("./source.js", () => ({ evidenceSource: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const ROOT = "/repo";
const MAIN = "/main";
const LEDGER = "/main/.kore/state/ledger.jsonl";
const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const TREE = { files: () => [], read: () => null };

const exists = vi.fn<(path: string) => Promise<boolean>>();
const deps = {
  fs: { exists },
  clock: { now: () => new Date("2026-12-01T00:00:00Z") },
  ids: {},
  runner: { run: vi.fn() },
} as unknown as CliDeps;

function row(overrides: Partial<StatusRow> & { id: string }): StatusRow {
  return {
    domain: "knowledge",
    file: FILE,
    line: 6,
    current: "built",
    computed: "built",
    changed: false,
    flagNamed: true,
    ...overrides,
  };
}

/** The status run answers with these rows and problems, in read-only mode. */
function statusRun(rows: StatusRow[], problems: Finding[] = []): void {
  vi.mocked(capabilityStatus).mockResolvedValue({
    code: 0,
    report: { mode: "read-only", capabilities: rows, written: [], problems },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  exists.mockResolvedValue(true);
  vi.mocked(evidenceSource).mockReturnValue(
    {} as ReturnType<typeof evidenceSource>,
  );
  statusRun([]);
});

describe("capabilityCheck: a status that differs from its evidence", () => {
  it("is a finding naming the file, the line, the capability and its evidence, and the regenerate command", async () => {
    statusRun([
      row({
        id: "kb-check",
        current: "live",
        computed: "built",
        changed: true,
      }),
    ]);

    const result = await capabilityCheck(deps, ROOT, TREE);

    expect(result.findings).toEqual([
      {
        file: FILE,
        line: 6,
        message:
          "capability kb-check is marked live but its evidence gives built",
        fix: "run node skills/bin/harness.mjs capability status --write to rewrite it",
      },
    ]);
    expect(result.warnings).toEqual([]);
    expect(result.lines).toEqual([]);
  });

  it("reports nothing when every status matches its evidence", async () => {
    statusRun([row({ id: "kb-check" }), row({ id: "kb-links" })]);

    expect(await capabilityCheck(deps, ROOT, TREE)).toEqual({
      findings: [],
      lines: [],
      warnings: [],
    });
  });

  it("reports each status run refusal as a finding, beside the differing rows", async () => {
    const refusal: Finding = {
      file: FILE,
      line: 9,
      message: "capability kb-links has no decided-by ADR",
      fix: "add one",
    };
    statusRun([], [refusal]);

    expect((await capabilityCheck(deps, ROOT, TREE)).findings).toEqual([
      refusal,
    ]);
  });
});

describe("capabilityCheck: with no ledger file (CI)", () => {
  beforeEach(() => {
    exists.mockResolvedValue(false);
  });

  it("is a warning, not a finding, for a live capability that names a flag", async () => {
    statusRun([
      row({
        id: "kb-check",
        current: "live",
        computed: "proven",
        changed: true,
        flagNamed: true,
      }),
    ]);

    const result = await capabilityCheck(deps, ROOT, TREE);

    expect(result.findings).toEqual([]);
    expect(result.warnings).toEqual([
      expect.objectContaining({
        file: FILE,
        message:
          "capability kb-check is marked live but its evidence gives proven",
      }),
    ]);
  });

  it("is a finding for a live capability with flag: none, which no activation can reach", async () => {
    statusRun([
      row({
        id: "kb-docs",
        current: "live",
        computed: "proven",
        changed: true,
        flagNamed: false,
      }),
    ]);

    const result = await capabilityCheck(deps, ROOT, TREE);

    expect(result.warnings).toEqual([]);
    expect(result.findings).toEqual([
      expect.objectContaining({ message: expect.stringContaining("kb-docs") }),
    ]);
  });

  it("is still a finding for any other differing status", async () => {
    statusRun([
      row({
        id: "kb-links",
        current: "proven",
        computed: "built",
        changed: true,
      }),
    ]);

    const result = await capabilityCheck(deps, ROOT, TREE);

    expect(result.warnings).toEqual([]);
    expect(result.findings).toHaveLength(1);
  });

  it("reads no activations, so the evidence source sees an empty ledger", async () => {
    await capabilityCheck(deps, ROOT, TREE);

    const source = vi.mocked(evidenceSource).mock.calls[0]?.[0];
    expect(source?.ledger).toBeDefined();
    expect(await source?.ledger.list({ kind: "flag.activated" })).toEqual({
      events: [],
      skipped: 0,
    });
    expect(Ledger).not.toHaveBeenCalled();
  });

  it("treats the ledger as missing when there is no main checkout to read it from", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);

    await capabilityCheck(deps, ROOT, TREE);

    expect(exists).not.toHaveBeenCalled();
    expect(Ledger).not.toHaveBeenCalled();
  });
});

describe("capabilityCheck: with the ledger file present", () => {
  it("compares a live capability that names a flag as a finding, since activations are read", async () => {
    statusRun([
      row({
        id: "kb-check",
        current: "live",
        computed: "proven",
        changed: true,
        flagNamed: true,
      }),
    ]);

    const result = await capabilityCheck(deps, ROOT, TREE);

    expect(result.warnings).toEqual([]);
    expect(result.findings).toHaveLength(1);
  });

  it("reads the ledger at the main checkout's ledger path", async () => {
    await capabilityCheck(deps, ROOT, TREE);

    expect(exists).toHaveBeenCalledWith(LEDGER);
    expect(Ledger).toHaveBeenCalledWith(deps.fs, deps.clock, deps.ids, LEDGER);
  });
});

describe("capabilityCheck: a run that cannot read its evidence", () => {
  it("is one line naming the call that failed, not an exception", async () => {
    vi.mocked(capabilityStatus).mockRejectedValue(
      new CommandError(
        "gh issue view 12 failed: HTTP 401. Set GH_TOKEN, or run gh auth login, then rerun.",
      ),
    );

    expect(await capabilityCheck(deps, ROOT, TREE)).toEqual({
      findings: [],
      lines: [
        "capability status could not read its evidence: gh issue view 12 failed: HTTP 401. Set GH_TOKEN, or run gh auth login, then rerun.",
      ],
      warnings: [],
    });
  });

  it("rethrows an error that is not a command error, rather than reporting a clean check", async () => {
    vi.mocked(capabilityStatus).mockRejectedValue(new TypeError("bug"));

    await expect(capabilityCheck(deps, ROOT, TREE)).rejects.toThrow(TypeError);
  });
});
