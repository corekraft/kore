import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ledgerPageRecord,
  reportPageChecks,
  runDecisionInbox,
} from "../decision/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { arrangeDefaults, ok } from "./decision-inbox-commands-support.js";
import { openLedger } from "./ledger-commands.js";
import { pagelessReaderOf } from "./decision-page-state.js";
import { context } from "./decision-two-way-digest-support.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  markerAuthorsOn: vi.fn(() => Promise.resolve(false)),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  decisionInboxCounterOn: vi.fn(),
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  heldLines: vi.fn(),
  runDecisionInbox: vi.fn(),
  reportPageChecks: vi.fn(),
  ledgerPageRecord: vi.fn(),
}));
vi.mock("../ledger/index.js");
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./decision-page-state.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-page-state.js")>()),
  pagelessReaderOf: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({
  ownerLogin: vi.fn(),
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
}));

const run = () => decisionInboxCommands["inbox"];
const STALE = [{ issue: 2301, page: { state: "stale" as const } }];

function withChecks(written: boolean) {
  return {
    ...ok(written),
    run: { ...ok(written).run, checks: STALE },
  } as never;
}

function recordingLedger() {
  const record = vi.fn(async () => ({ ok: true as const, event: {} }));
  vi.mocked(openLedger).mockResolvedValue({ ledger: { record } } as never);
  return record;
}

beforeEach(() => {
  arrangeDefaults();
  pagelessReturns({ items: [] });
  vi.mocked(ledgerPageRecord).mockReturnValue(async () => ({ ok: true }));
});

describe("decision inbox hands the page checks of its run to the page report", () => {
  it("passes the checks, a stderr port and a ledger record to the report, with the command's name", async () => {
    const record = recordingLedger();
    const { ctx, deps } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(withChecks(true));

    await run()?.run(ctx);

    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.objectContaining({
        stderr: expect.any(Function),
        record: expect.any(Function),
      }),
      "decision inbox",
      STALE,
    );
    const ports = vi.mocked(reportPageChecks).mock.calls[0]?.[0];
    ports?.stderr("probe");
    expect(deps.stderr).toHaveBeenCalledWith("probe");
    expect(ledgerPageRecord).toHaveBeenCalledWith(
      expect.objectContaining({ record }),
      expect.any(String),
    );
  });

  it("on a dry run passes the checks with no record port, so the report writes no event", async () => {
    const record = recordingLedger();
    const { ctx } = context({ "dry-run": true }, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(withChecks(false));

    await run()?.run(ctx);

    expect(reportPageChecks).toHaveBeenCalledWith(
      expect.not.objectContaining({ record: expect.anything() }),
      "decision inbox",
      STALE,
    );
    expect(ledgerPageRecord).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

function pagelessReturns(read: unknown): void {
  vi.mocked(pagelessReaderOf).mockReturnValue(async () => read as never);
}

describe("decision inbox lists the items with no current decision page", () => {
  it("prints one line that names each such item and its label on stdout", async () => {
    const { ctx, deps } = context({}, false);
    pagelessReturns({ items: [{ number: 2302, label: "ready-for-human" }] });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      expect.stringContaining("#2302 (ready-for-human)"),
    );
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ pageless: expect.anything() }),
    );
  });

  it("gives the same list under withoutPage in --json", async () => {
    const { ctx, deps } = context({}, true);
    pagelessReturns({ items: [{ number: 2302, label: "ready-for-human" }] });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    const printed = JSON.parse(
      String(vi.mocked(deps.stdout).mock.calls[0]?.[0]),
    );
    expect(printed.withoutPage).toEqual([
      { number: 2302, label: "ready-for-human" },
    ]);
  });

  it("names a failed read on stderr, and gives null under withoutPage in --json, not an empty list", async () => {
    const { ctx, deps } = context({}, true);
    pagelessReturns({ error: "gh could not list the issues" });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh could not list the issues"),
    );
    const printed = JSON.parse(
      String(vi.mocked(deps.stdout).mock.calls[0]?.[0]),
    );
    expect(printed.withoutPage).toBeNull();
  });

  it("gives an empty withoutPage in --json, and prints no list line, when every item has a current page", async () => {
    const { ctx, deps } = context({}, true);
    pagelessReturns({ items: [] });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    const printed = JSON.parse(
      String(vi.mocked(deps.stdout).mock.calls[0]?.[0]),
    );
    expect(printed.withoutPage).toEqual([]);
    expect(deps.stdout).toHaveBeenCalledTimes(1);
  });
});
