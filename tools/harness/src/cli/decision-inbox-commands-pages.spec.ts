import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ledgerPageRecord,
  reportIncompleteBriefs,
  reportPageChecks,
  runDecisionInbox,
} from "../decision/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import {
  arrangeDefaults,
  ok,
  WRITTEN,
} from "./decision-inbox-commands-support.js";
import { inboxFlags, type InboxFlags } from "./decision-inbox-flags.js";
import { openLedger } from "./ledger-commands.js";
import { context } from "./decision-two-way-digest-support.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionBriefDedupeOn: vi.fn(),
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
vi.mock("./decision-inbox-flags.js", () => ({ inboxFlags: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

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
const FLAGS: InboxFlags = {
  twoWayOn: true,
  charterOn: false,
  recheckOn: false,
  counterOn: false,
  carriedOf: undefined,
  pageless,
};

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
  vi.mocked(inboxFlags).mockResolvedValue({
    ...FLAGS,
    pageState: PAGE_STATE,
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
      "The decision page of #2307 cannot be read, so #2307 is not in the list of items with no current decision page: gh failed. Fix that read, then rerun harness decision inbox.\n",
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

describe("decision inbox ends the unreadable page warning with one full stop before the fix", () => {
  it("does not double the full stop of a cause that ends in one", async () => {
    const { ctx, deps } = context({}, false);
    pagelessReturns({
      items: [],
      unknown: [{ number: 2307, cause: "gh failed: HTTP 502." }],
    });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false));

    await run()?.run(ctx);

    expect(stderrOf(deps.stderr)).toContain(
      "gh failed: HTTP 502. Fix that read, then rerun harness decision inbox.\n",
    );
  });
});

describe("decision inbox acts on what its flags give for the page read", () => {
  it("on a refusal, exits 1 with it, starts no run, records and prints nothing", async () => {
    const record = recordingLedger();
    const { ctx, deps } = context({}, false);
    vi.mocked(inboxFlags).mockResolvedValue("the pages cannot be listed");

    await expect(run()?.run(ctx)).resolves.toBe(1);

    expect(stderrOf(deps.stderr)).toBe("the pages cannot be listed\n");
    expect(runDecisionInbox).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(deps.stdout).not.toHaveBeenCalled();
  });
});

describe("decision inbox when the owner-pages listing fails with the gate off", () => {
  it("warns on stderr with the cause, exits 0 and still writes the inbox with no page read", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(inboxFlags).mockResolvedValue(FLAGS);
    pagelessReturns({ error: "gh could not list owner-pages: HTTP 502." });
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(true));

    await expect(run()?.run(ctx)).resolves.toBe(0);

    expect(stderrOf(deps.stderr)).toBe(
      "The items with no current decision page could not be listed: gh could not list owner-pages: HTTP 502.\n",
    );
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dryRun: false }),
    );
    expect(stdoutOf(deps.stdout)).toContain(WRITTEN);
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ pageState: expect.anything() }),
    );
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
