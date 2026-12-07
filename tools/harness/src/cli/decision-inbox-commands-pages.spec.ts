import { beforeEach, describe, expect, it, vi } from "vitest";
import { runDecisionInbox } from "../decision/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { arrangeDefaults, ok } from "./decision-inbox-commands-support.js";
import { openLedger } from "./ledger-commands.js";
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
}));
vi.mock("../ledger/index.js");
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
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
});

describe("decision inbox warns about a one-way page that is not current", () => {
  it("names the issue and its state on stderr, and records a decision.page-warned event", async () => {
    const record = recordingLedger();
    const { ctx, deps } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(withChecks(true));

    await run()?.run(ctx);

    expect(deps.stderr).toHaveBeenCalledWith(expect.stringContaining("#2301"));
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "decision.page-warned",
        number: 2301,
        label: "stale decision inbox",
      }),
    );
  });

  it("on a dry run still names the page on stderr, and records nothing", async () => {
    const record = recordingLedger();
    const { ctx, deps } = context({ "dry-run": true }, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(withChecks(false));

    await run()?.run(ctx);

    expect(deps.stderr).toHaveBeenCalledWith(expect.stringContaining("#2301"));
    expect(record).not.toHaveBeenCalled();
  });
});
