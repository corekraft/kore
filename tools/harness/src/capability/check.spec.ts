import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "../kb/index.js";
import { Ledger } from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { CommandError } from "../runtime/index.js";
import { capabilityStatus, type StatusRow } from "./command.js";
import { evidenceSource } from "./source.js";
import { capabilityCheck } from "./check.js";

vi.mock("./command.js", () => ({ capabilityStatus: vi.fn() }));
vi.mock("./source.js", () => ({ evidenceSource: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: vi.fn(),
}));

const ROOT = "/repo";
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

function statusRun(rows: StatusRow[], problems: Finding[] = []): void {
  vi.mocked(capabilityStatus).mockResolvedValue({
    code: 0,
    report: { mode: "read-only", capabilities: rows, written: [], problems },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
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

describe("capabilityCheck: a live row with no activation record in git", () => {
  it("is a finding, not a warning, for a live capability that names a flag", async () => {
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
    expect(result.findings).toEqual([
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
});

describe("capabilityCheck: the ledger does not change the result", () => {
  it("gives the same findings with a ledger file, with an empty one and with no file", async () => {
    statusRun([
      row({
        id: "kb-check",
        current: "live",
        computed: "proven",
        changed: true,
      }),
    ]);

    exists.mockResolvedValue(true);
    const withLedger = await capabilityCheck(deps, ROOT, TREE);
    exists.mockResolvedValue(false);
    const withoutLedger = await capabilityCheck(deps, ROOT, TREE);

    expect(withLedger).toEqual(withoutLedger);
    expect(withLedger.findings).toHaveLength(1);
  });

  it("never opens the ledger, and hands the evidence source no ledger", async () => {
    await capabilityCheck(deps, ROOT, TREE);

    expect(Ledger).not.toHaveBeenCalled();
    const input = vi.mocked(evidenceSource).mock.calls[0]?.[0];
    expect(input).toBeDefined();
    expect(input).not.toHaveProperty("ledger");
  });
});

describe("capabilityCheck: a records file that cannot be read", () => {
  it("reports the malformed records file as one problem line naming the file, not an exception", async () => {
    vi.mocked(capabilityStatus).mockRejectedValue(
      new CommandError(
        "infra/activations.yaml is not JSON-compatible YAML. Fix the syntax, then rerun.",
      ),
    );

    expect(await capabilityCheck(deps, ROOT, TREE)).toEqual({
      findings: [],
      lines: [
        "capability status could not read its evidence: infra/activations.yaml is not JSON-compatible YAML. Fix the syntax, then rerun.",
      ],
      warnings: [],
    });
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
