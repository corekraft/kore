import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ledgerPageRecord,
  ownerPageGateOn,
  reportIncompleteBriefs,
  reportPageChecks,
  runDecisionInbox,
} from "../decision/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { arrangeDefaults, ok } from "./decision-inbox-commands-support.js";
import { openLedger } from "./ledger-commands.js";
import { listedPagesOf } from "./decision-page-state.js";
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
  reportIncompleteBriefs: vi.fn(),
  ledgerPageRecord: vi.fn(),
}));
vi.mock("../ledger/index.js");
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./decision-page-state.js", () => ({ listedPagesOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  ownerLogin: vi.fn(),
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
}));

const run = () => decisionInboxCommands["inbox"];
const STALE = [{ issue: 2301, page: { state: "stale" as const } }];

function withRun(written: boolean, more: object) {
  return {
    ...ok(written),
    run: { ...ok(written).run, ...more },
  } as never;
}

function withChecks(written: boolean) {
  return withRun(written, { checks: STALE });
}

const PAGE_STATE = vi.fn();
const pageless = vi.fn();

function printedOf(stdout: (text: string) => void) {
  return JSON.parse(String(vi.mocked(stdout).mock.calls[0]?.[0]));
}

function recordingLedger() {
  const record = vi.fn(async () => ({ ok: true as const, event: {} }));
  vi.mocked(openLedger).mockResolvedValue({ ledger: { record } } as never);
  return record;
}

beforeEach(() => {
  arrangeDefaults();
  pagelessReturns({ items: [], unknown: [] });
  vi.mocked(listedPagesOf).mockResolvedValue({
    pageState: PAGE_STATE,
    pageless,
  });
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
  pageless.mockReset();
  pageless.mockResolvedValue(read);
}

const LISTED = [
  { number: 2302, label: "ready-for-human" },
  { number: 2303, incomplete: true },
  { number: 2304, label: "decision:one-way-wait", incomplete: true },
  { number: 2305 },
];

const LIST_LINE =
  "Items with no current decision page: #2302 (ready-for-human), #2303 (incomplete), #2304 (decision:one-way-wait, incomplete), #2305. A researcher completes each incomplete brief first; the decision-page role writes the page for each other item.\n";

const stdoutOf = (stdout: (text: string) => void) =>
  vi
    .mocked(stdout)
    .mock.calls.map(([text]) => text)
    .join("");

const stderrOf = stdoutOf;

describe("decision inbox lists the items with no current decision page", () => {
  it("prints one line that names each such item, its label and an incomplete brief on stdout", async () => {
    const { ctx, deps } = context({}, false);
    pagelessReturns({ items: LISTED, unknown: [] });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(stdoutOf(deps.stdout)).toContain(LIST_LINE);
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ pageless: expect.anything() }),
    );
  });

  it("builds the list from what the run read and withheld", async () => {
    const { ctx } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(
      withRun(false, {
        checks: STALE,
        withheld: [2301],
        incomplete: [2303],
        wouldWithhold: [],
      }),
    );

    await run()?.run(ctx);

    expect(pageless).toHaveBeenCalledWith({
      checks: STALE,
      withheld: [2301],
      incomplete: [2303],
    });
  });

  it("gives the same list under withoutPage in --json, and the unread items under unknownPage", async () => {
    const { ctx, deps } = context({}, true);
    pagelessReturns({
      items: LISTED,
      unknown: [{ number: 2307, cause: "gh failed" }],
    });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(printedOf(deps.stdout)).toMatchObject({
      withoutPage: LISTED,
      unknownPage: [{ number: 2307, cause: "gh failed" }],
    });
  });
});

describe("decision inbox keeps an unreadable page apart from that list", () => {
  it("names each unread item and its cause on stderr, once, leaving out one the page warnings already named", async () => {
    const { ctx, deps } = context({}, false);
    pagelessReturns({
      items: [],
      unknown: [
        { number: 2307, cause: "gh failed" },
        { number: 2308, cause: "gh timed out" },
      ],
    });
    vi.mocked(runDecisionInbox).mockResolvedValue(
      withRun(false, {
        checks: [
          { issue: 2308, page: { state: "unknown", cause: "gh timed out" } },
        ],
      }),
    );

    await run()?.run(ctx);

    expect(stderrOf(deps.stderr)).toBe(
      "The decision page of #2307 cannot be read, so #2307 is not in the list of items with no current decision page: gh failed\n",
    );
  });

  it("names a failed read on stderr, and gives null under both page fields in --json, not an empty list", async () => {
    const { ctx, deps } = context({}, true);
    pagelessReturns({ error: "gh could not list the issues" });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh could not list the issues"),
    );
    expect(printedOf(deps.stdout)).toMatchObject({
      withoutPage: null,
      unknownPage: null,
    });
  });

  it("gives empty page fields in --json when every item has a current page", async () => {
    const { ctx, deps } = context({}, true);
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(printedOf(deps.stdout)).toMatchObject({
      withoutPage: [],
      unknownPage: [],
    });
  });

  it("prints no list line in text when every item has a current page", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false) as never);

    await run()?.run(ctx);

    expect(stdoutOf(deps.stdout)).not.toContain(
      "Items with no current decision page",
    );
  });
});

describe("decision inbox when the owner-pages listing fails", () => {
  const CAUSE = "gh decision pages on owner-pages failed: HTTP 502.";

  beforeEach(() => {
    vi.mocked(listedPagesOf).mockResolvedValue({ error: CAUSE });
  });

  it("with the gate on, exits 1 naming the cause and starts no run, so nothing is written", async () => {
    const record = recordingLedger();
    const { ctx, deps } = context({}, false);
    vi.mocked(ownerPageGateOn).mockResolvedValue(true);

    await expect(run()?.run(ctx)).resolves.toBe(1);

    expect(stderrOf(deps.stderr)).toBe(
      "The decision pages on owner-pages cannot be listed, so owner-page-gate cannot tell which items have a page, and the decision inbox writes nothing: gh decision pages on owner-pages failed: HTTP 502. Fix that read, then rerun harness decision inbox.\n",
    );
    expect(runDecisionInbox).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("with the gate off, warns on stderr and runs the inbox with no page read", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(ownerPageGateOn).mockResolvedValue(false);
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(true) as never);

    await expect(run()?.run(ctx)).resolves.toBe(0);

    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ pageState: expect.anything() }),
    );
    expect(stderrOf(deps.stderr)).toContain(CAUSE);
  });
});

describe("decision inbox records the incomplete briefs the gate would withhold", () => {
  it("hands them to the page report with a stderr port and a ledger record", async () => {
    recordingLedger();
    const { ctx } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(
      withRun(true, { checks: [], wouldWithhold: [2303] }),
    );

    await run()?.run(ctx);

    expect(reportIncompleteBriefs).toHaveBeenCalledWith(
      expect.objectContaining({ record: expect.any(Function) }),
      "decision inbox",
      [2303],
    );
  });

  it("on a dry run gives the report no record port", async () => {
    recordingLedger();
    const { ctx } = context({ "dry-run": true }, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(
      withRun(false, { checks: [], wouldWithhold: [2303] }),
    );

    await run()?.run(ctx);

    expect(reportIncompleteBriefs).toHaveBeenCalledWith(
      expect.not.objectContaining({ record: expect.anything() }),
      "decision inbox",
      [2303],
    );
  });
});
