import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ledgerPageRecord,
  ownerPageGateOn,
  reportPageChecks,
} from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import { runTriage, TriageError } from "../triage/index.js";
import { pageStateReader } from "./decision-page-state.js";
import { openLedger } from "./ledger-commands.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import {
  reportTriagePages,
  runTriageWithPages,
  trustedBodies,
  triagePageOptions,
} from "./triage-run-reads.js";

vi.mock("../decision/index.js", () => ({
  ledgerPageRecord: vi.fn(),
  ownerPageGateOn: vi.fn(),
  reportPageChecks: vi.fn(),
}));
vi.mock("./decision-page-state.js", () => ({ pageStateReader: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({ trustedIssueComments: vi.fn() }));
vi.mock("../triage/index.js", () => ({
  runTriage: vi.fn(),
  TriageError: class FakeTriageError extends Error {},
}));

const LEDGER = { record: vi.fn() };
const RUNNER = { run: vi.fn() };
const NOW = new Date("2026-12-07T10:00:00.000Z");

function context() {
  const stderr = vi.fn();
  return {
    context: {
      deps: {
        runner: RUNNER,
        fs: {},
        stderr,
        clock: { now: () => NOW },
      },
    } as unknown as CommandContext,
    stderr,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ledgerPageRecord).mockReturnValue(vi.fn() as never);
  vi.mocked(ownerPageGateOn).mockResolvedValue(false);
});

describe("the page options of a triage run", () => {
  it("passes the gate flag the local overlay sets, and a page reader for the repository", async () => {
    vi.mocked(ownerPageGateOn).mockResolvedValue(true);
    const reader = vi.fn();
    vi.mocked(pageStateReader).mockReturnValue(reader);
    const { context: ctx } = context();

    const options = await triagePageOptions(ctx, "o/r", "/repo");

    expect(options.pageGateOn).toBe(true);
    expect(options.page).toBe(reader);
    expect(pageStateReader).toHaveBeenCalledWith(RUNNER, "o/r");
    expect(ownerPageGateOn).toHaveBeenCalledWith(expect.anything(), "/repo");
  });
});

describe("the page report of a triage run", () => {
  it("reports no page and opens no ledger when no issue carried a page check", async () => {
    const { context: ctx } = context();
    await reportTriagePages(ctx, [{ number: 5, outcome: "left", message: "" }]);
    expect(openLedger).not.toHaveBeenCalled();
    expect(reportPageChecks).not.toHaveBeenCalled();
  });

  it("reports each page check for the triage run command, with the ledger to record it", async () => {
    const { context: ctx } = context();
    await reportTriagePages(ctx, [
      { number: 5, outcome: "left", message: "", page: { state: "missing" } },
      { number: 6, outcome: "ready-for-agent", message: "" },
    ]);
    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.objectContaining({ stderr: expect.any(Function) }),
      "triage run",
      [{ issue: 5, page: { state: "missing" } }],
    );
  });

  it("names a ledger that cannot open, and still reports the page without recording it", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no repository root" });
    const { context: ctx, stderr } = context();
    await reportTriagePages(ctx, [
      { number: 5, outcome: "left", message: "", page: { state: "stale" } },
    ]);
    expect(stderr).toHaveBeenCalledWith("no repository root\n");
    expect(reportPageChecks).toHaveBeenCalledWith(
      { stderr: expect.any(Function) },
      "triage run",
      [{ issue: 5, page: { state: "stale" } }],
    );
  });
});

describe("the trusted comment bodies a triage run reads", () => {
  it("returns the bodies of the trusted comments on the issue", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [{ body: "one" }, { body: "two" }],
    } as never);
    const { context: ctx } = context();
    expect(await trustedBodies(ctx, "o/r", 5, {} as never)).toEqual([
      "one",
      "two",
    ]);
  });

  it("refuses with a TriageError when the comments cannot be read, so the reject notices are not missed", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "gh failed",
    } as never);
    const { context: ctx } = context();
    await expect(trustedBodies(ctx, "o/r", 5, {} as never)).rejects.toThrow(
      TriageError,
    );
  });
});

describe("a triage run with its page report", () => {
  it("runs the triage, reports the pages it found, and returns the results unchanged", async () => {
    const results = [
      {
        number: 5,
        outcome: "left" as const,
        message: "",
        page: { state: "missing" as const },
      },
    ];
    vi.mocked(runTriage).mockResolvedValue(results);
    const { context: ctx } = context();

    const returned = await runTriageWithPages(ctx, {} as never, "sender", {
      charterOn: false,
    });

    expect(runTriage).toHaveBeenCalledWith({}, "sender", { charterOn: false });
    expect(returned).toBe(results);
    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.anything(),
      "triage run",
      [{ issue: 5, page: { state: "missing" } }],
    );
  });
});
