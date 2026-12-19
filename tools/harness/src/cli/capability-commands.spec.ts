import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  capabilityStatus,
  evidenceSource,
  repositoryTree,
  type StatusReport,
} from "../capability/index.js";
import { fakeContext } from "./command-support.js";
import { capabilityCommands } from "./capability-commands.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../capability/index.js", () => ({
  capabilityStatus: vi.fn(),
  evidenceSource: vi.fn(() => ({ source: true })),
  repositoryTree: vi.fn(() => Promise.resolve({ tree: true })),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("../kb/index.js", () => ({
  format: (problem: {
    file: string;
    line: number;
    message: string;
    fix: string;
  }) => `${problem.file}:${problem.line}: ${problem.message}; ${problem.fix}`,
}));

const status = capabilityCommands.status;
const FILE = "docs/domains/knowledge/CAPABILITIES.md";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list: vi.fn() } as never,
  });
});

function report(overrides: Partial<StatusReport> = {}): StatusReport {
  return {
    mode: "read-only",
    capabilities: [
      {
        id: "kb-check",
        domain: "knowledge",
        file: FILE,
        line: 6,
        current: "built",
        computed: "built",
        changed: false,
        flagNamed: true,
      },
      {
        id: "kb-links",
        domain: "knowledge",
        file: FILE,
        line: 7,
        current: "decided",
        computed: "built",
        changed: true,
        flagNamed: true,
      },
    ],
    written: [],
    problems: [],
    ...overrides,
  };
}

describe("mode", () => {
  it("is read-only by default, and passes the root, file system, tree and evidence source to the run", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report(),
    });
    const { context, deps } = fakeContext();
    await status.run(context);
    expect(capabilityStatus).toHaveBeenCalledWith("read-only", {
      root: "/repo",
      fs: deps.fs,
      tree: { tree: true },
      source: { source: true },
      clock: deps.clock,
    });
    expect(repositoryTree).toHaveBeenCalledWith(deps.runner, deps.fs, "/repo");
    expect(evidenceSource).toHaveBeenCalledWith(
      expect.objectContaining({
        root: "/repo",
        tree: { tree: true },
      }),
    );
  });

  it("is write with --write and check with --check", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report(),
    });
    await status.run(fakeContext({ options: { write: true } }).context);
    expect(capabilityStatus).toHaveBeenLastCalledWith(
      "write",
      expect.anything(),
    );
    await status.run(fakeContext({ options: { check: true } }).context);
    expect(capabilityStatus).toHaveBeenLastCalledWith(
      "check",
      expect.anything(),
    );
  });

  it("refuses --write with --check, naming both, and runs nothing", async () => {
    const { context } = fakeContext({ options: { write: true, check: true } });
    await expect(status.run(context)).rejects.toThrow(
      "capability status takes --write or --check, not both",
    );
    expect(capabilityStatus).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("runs without the ledger, since activations are read from git, so an unopenable ledger does not stop it", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      error: "no main checkout to hold the ledger",
    });
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report(),
    });
    const { context } = fakeContext();
    expect(await status.run(context)).toBe(0);
    expect(capabilityStatus).toHaveBeenCalled();
  });
});

describe("output", () => {
  it("prints each capability's status, the change it would make, and the summary, exiting with the run's code", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report(),
    });
    const { context, out, err } = fakeContext();
    expect(await status.run(context)).toBe(0);
    expect(out()).toBe(
      [
        "knowledge/kb-check: built",
        "knowledge/kb-links: decided -> built",
        "capability status: 1 would change; run harness capability status --write to rewrite them",
        "",
      ].join("\n"),
    );
    expect(err()).toBe("");
  });

  it("names the files a write rewrote, with the count of status tokens", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report({ mode: "write", written: [FILE] }),
    });
    const { context, out } = fakeContext({ options: { write: true } });
    await status.run(context);
    expect(out()).toContain(
      `capability status: wrote 1 status token(s) in 1 file(s): ${FILE}`,
    );
  });

  it("says a check that finds a difference, on stderr, and exits with the run's code", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 1,
      report: report({ mode: "check" }),
    });
    const { context, out, err } = fakeContext({ options: { check: true } });
    expect(await status.run(context)).toBe(1);
    expect(out()).toBe("");
    expect(err()).toContain(
      "capability status: 1 differ from their evidence; run harness capability status --write to rewrite them",
    );
  });
});

describe("problems and JSON", () => {
  it("prints each problem as file, line, message and fix on stderr, and says nothing was written", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 1,
      report: report({
        mode: "write",
        problems: [
          {
            file: FILE,
            line: 6,
            message: "capability kb-check decided-by names no single ADR",
            fix: "list one accepted ADR number in decided-by",
          },
        ],
      }),
    });
    const { context, err, out } = fakeContext({ options: { write: true } });
    expect(await status.run(context)).toBe(1);
    expect(out()).toBe("");
    expect(err()).toContain(
      `${FILE}:6: capability kb-check decided-by names no single ADR; list one accepted ADR number in decided-by`,
    );
    expect(err()).toContain(
      "capability status: refused, 1 problem(s); nothing written",
    );
  });

  it("prints the report as one JSON object with --json, on stdout when it passes", async () => {
    vi.mocked(capabilityStatus).mockResolvedValue({
      code: 0,
      report: report(),
    });
    const { context, out } = fakeContext({ json: true });
    await status.run(context);
    expect(JSON.parse(out())).toEqual({
      mode: "read-only",
      capabilities: [
        {
          id: "kb-check",
          domain: "knowledge",
          file: FILE,
          line: 6,
          current: "built",
          computed: "built",
          changed: false,
        },
        {
          id: "kb-links",
          domain: "knowledge",
          file: FILE,
          line: 7,
          current: "decided",
          computed: "built",
          changed: true,
        },
      ],
      written: [],
      problems: [],
    });
  });
});
