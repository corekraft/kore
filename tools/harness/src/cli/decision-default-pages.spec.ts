import { beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerPageRecord, reportPageChecks } from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { pageStateReader } from "./decision-page-state.js";
import { reportDefaultPages } from "./decision-default-ports.js";

vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  ledgerPageRecord: vi.fn(),
  reportPageChecks: vi.fn(),
}));
vi.mock("./decision-page-state.js", () => ({ pageStateReader: vi.fn() }));

const RUNNER = { run: vi.fn() } as unknown as Runner;
const LEDGER = { record: vi.fn() } as unknown as Ledger;
const NOW = new Date("2026-12-07T10:00:00.000Z");
const REPO = "o/r";

function context() {
  const stderr = vi.fn();
  return {
    context: {
      deps: { runner: RUNNER, stderr, clock: { now: () => NOW } },
    } as unknown as CommandContext,
    stderr,
  };
}

const LABELLED = {
  issue: 5,
  action: "one-way" as const,
  reasons: [],
  labelled: true as const,
};
const UNLABELLED = { issue: 6, action: "one-way" as const, reasons: [] };

let reader: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  reader = vi.fn(async () => ({ state: "missing" as const }));
  vi.mocked(pageStateReader).mockReturnValue(reader as never);
  vi.mocked(ledgerPageRecord).mockReturnValue(vi.fn() as never);
});

describe("the page report of the default command", () => {
  it("reads the page of each labelled one-way result, and no other result", async () => {
    const { context: ctx } = context();
    await reportDefaultPages(ctx, false, LEDGER, REPO, [LABELLED, UNLABELLED]);
    expect(pageStateReader).toHaveBeenCalledWith(RUNNER, REPO);
    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader).toHaveBeenCalledWith(5);
  });

  it("reports each labelled page as a check for the decision default command, recording it in a live run", async () => {
    const { context: ctx } = context();
    await reportDefaultPages(ctx, false, LEDGER, REPO, [LABELLED]);
    expect(ledgerPageRecord).toHaveBeenCalledWith(LEDGER, NOW.toISOString());
    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.objectContaining({ record: expect.any(Function) }),
      "decision default",
      [{ issue: 5, page: { state: "missing" } }],
    );
  });

  it("reports without recording in a dry run, so the ledger is not written", async () => {
    const { context: ctx } = context();
    await reportDefaultPages(ctx, true, LEDGER, REPO, [LABELLED]);
    expect(ledgerPageRecord).not.toHaveBeenCalled();
    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.not.objectContaining({ record: expect.anything() }),
      "decision default",
      [{ issue: 5, page: { state: "missing" } }],
    );
  });

  it("reads and reports nothing when no result is labelled", async () => {
    const { context: ctx } = context();
    await reportDefaultPages(ctx, false, LEDGER, REPO, [UNLABELLED]);
    expect(reader).not.toHaveBeenCalled();
    expect(reportPageChecks).not.toHaveBeenCalled();
  });
});
