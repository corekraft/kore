import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionInboxRecheckOn,
  decisionTwoWayCheckOn,
  heldLines,
  runDecisionInbox,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson } from "../ledger/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import {
  DIGEST,
  NOW,
  OWNER,
  REPO,
  SINCE,
  context,
} from "./decision-two-way-digest-support.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("./decision-page-state.js", () => ({
  listedPagesOf: async () => ({
    pageState: async () => ({ state: "current" }),
    pageless: async () => ({ items: [], unknown: [] }),
  }),
}));
vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionInboxCounterOn: vi.fn(),
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  heldLines: vi.fn(),
  markerAuthorsOn: vi.fn(),
  runDecisionInbox: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
  ownerLogin: vi.fn(),
}));

const LEDGER = { list: vi.fn() };
const ROOT = "/repo";
const INBOX = "Open owner decisions: 1";
const WRITTEN =
  "Wrote the decision inbox and the two-way digest into the owner-items issue.\n";
const HELD = {
  issue: 2300,
  researcher: "researcher ada",
  checkedAgainst: "a".repeat(40),
  main: "b".repeat(40),
};

const run = () => decisionInboxCommands["inbox"];

function holding(): void {
  vi.mocked(runDecisionInbox).mockResolvedValue({
    ok: true,
    run: {
      since: SINCE,
      inbox: INBOX,
      digest: DIGEST,
      held: [HELD],
      written: true,
    },
  } as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(decisionInboxRecheckOn).mockResolvedValue(false);
  vi.mocked(heldLines).mockReturnValue("");
  vi.mocked(readDigestSource).mockResolvedValue("read refused");
  holding();
});

describe("decision inbox reads the re-check flag and prints the briefs it holds back (#2232)", () => {
  it("reads decision-inbox-recheck from the local overlay, and prints the held briefs between the inbox and the digest", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(decisionInboxRecheckOn).mockResolvedValue(true);
    vi.mocked(heldLines).mockReturnValue("HELD LINES\n");

    await run()?.run(ctx);

    expect(vi.mocked(decisionInboxRecheckOn).mock.calls[0]?.[1]).toBe(ROOT);
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ recheckOn: true, now: NOW.toISOString() }),
    );
    expect(heldLines).toHaveBeenCalledWith([HELD]);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${INBOX}\nHELD LINES\n${DIGEST.text}\n${WRITTEN}`,
    );
  });

  it("refuses with exit 1 and nothing written when decision-inbox-recheck is malformed", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(decisionInboxRecheckOn).mockRejectedValue(
      new FlagError("the local overlay's decision-inbox-recheck is malformed"),
    );

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "the local overlay's decision-inbox-recheck is malformed\n",
    );
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });
});

describe("decision inbox's --json carries held only while the re-check is on (#2232)", () => {
  it("prints the held briefs under --json, each with its researcher, while the re-check is on", async () => {
    const { ctx, deps } = context({}, true);
    vi.mocked(decisionInboxRecheckOn).mockResolvedValue(true);

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        dryRun: false,
        written: true,
        since: SINCE,
        inbox: INBOX,
        digest: DIGEST.model,
        withoutPage: [],
        unknownPage: [],
        held: [HELD],
      })}\n`,
    );
  });

  it("prints held as an empty list under --json while the re-check is on and holds nothing", async () => {
    const { ctx, deps } = context({}, true);
    vi.mocked(decisionInboxRecheckOn).mockResolvedValue(true);
    vi.mocked(runDecisionInbox).mockResolvedValue({
      ok: true,
      run: {
        since: SINCE,
        inbox: INBOX,
        digest: DIGEST,
        held: [],
        written: true,
      },
    });

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        dryRun: false,
        written: true,
        since: SINCE,
        inbox: INBOX,
        digest: DIGEST.model,
        withoutPage: [],
        unknownPage: [],
        held: [],
      })}\n`,
    );
  });

  it("prints main's exact object with no held key while the re-check is off, even when the run reports a held brief", async () => {
    const { ctx, deps } = context({}, true);

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        dryRun: false,
        written: true,
        since: SINCE,
        inbox: INBOX,
        digest: DIGEST.model,
        withoutPage: [],
        unknownPage: [],
      })}\n`,
    );
  });
});
