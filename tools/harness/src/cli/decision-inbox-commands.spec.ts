import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionCharterMatcherOn,
  decisionInboxCounterOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  runDecisionInbox,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson } from "../ledger/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import {
  LEDGER,
  ROOT,
  arrangeDefaults,
  ok,
} from "./decision-inbox-commands-support.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import {
  NOW,
  OWNER,
  REPO,
  SINCE,
  context,
} from "./decision-two-way-digest-support.js";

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

beforeEach(() => {
  arrangeDefaults();
});

describe("decision inbox hands the run what it reads", () => {
  it("runs the inbox for the repository, the owner, the two-way check, the clock and the root, and hands it the runner", async () => {
    const { ctx, deps } = context({}, false);

    await run()?.run(ctx);

    expect(runDecisionInbox).toHaveBeenCalledWith(deps.runner, {
      repo: REPO,
      cwd: ROOT,
      owner: OWNER,
      now: NOW.toISOString(),
      twoWayOn: true,
      recheckOn: false,
      counterOn: false,
      dryRun: false,
      readDigest: expect.any(Function),
      pageState: expect.any(Function),
    });
    expect(vi.mocked(decisionTwoWayCheckOn).mock.calls[0]?.[1]).toBe(ROOT);
  });

  it("passes a dry run's flag through as dryRun, so the run renders and writes nothing", async () => {
    const { ctx } = context({ "dry-run": true }, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false));

    await run()?.run(ctx);

    expect(vi.mocked(runDecisionInbox).mock.calls[0]?.[1]?.dryRun).toBe(true);
  });

  it("reads the digest's sources through the ledger and the digest reads, for the window the run gives", async () => {
    const { ctx } = context({}, false);
    vi.mocked(runDecisionInbox).mockImplementation(async (_runner, input) => {
      await input.readDigest("2026-11-22");
      return ok(true);
    });
    vi.mocked(readDigestSource).mockResolvedValue("read refused");

    await run()?.run(ctx);

    expect(readDigestSource).toHaveBeenCalledWith(
      ctx,
      LEDGER,
      REPO,
      "2026-11-22",
      expect.any(String),
    );
  });

  it("hands the digest reads a refusal text that names a command the inbox can run, never a --since the inbox does not have", async () => {
    const { ctx } = context({}, false);
    vi.mocked(runDecisionInbox).mockImplementation(async (_runner, input) => {
      await input.readDigest(SINCE);
      return ok(true);
    });
    vi.mocked(readDigestSource).mockResolvedValue("read refused");

    await run()?.run(ctx);

    const hint = vi.mocked(readDigestSource).mock.calls[0]?.[4];
    expect(hint).toMatch(/decision two-way-digest --since/);
    expect(hint).not.toMatch(/Pass a later/);
  });

  it("hands the digest reads the exact limit hint: the window starts at the earlier of the owner's latest untagged comment's day and seven days back, so posting an untagged comment can shorten it, and a later window is read with two-way-digest", async () => {
    const { ctx } = context({}, false);
    vi.mocked(runDecisionInbox).mockImplementation(async (_runner, input) => {
      await input.readDigest(SINCE);
      return ok(true);
    });
    vi.mocked(readDigestSource).mockResolvedValue("read refused");

    await run()?.run(ctx);

    expect(vi.mocked(readDigestSource).mock.calls[0]?.[4]).toBe(
      "The decision inbox cannot shorten its window, so it writes nothing. The window starts at the earlier of the day of the owner's latest untagged comment on #1923 and seven days back, so posting an untagged comment there brings the start to at most seven days back, which can shorten a window an older comment stretched. Read a later window with `harness decision two-way-digest --since <day>`, which prints it without touching #1923.",
    );
  });
});

describe("decision inbox reads the counter flag and hands the run what it says (#2636)", () => {
  it("reads decision-inbox-counter from the local overlay, and hands the run counterOn: true while it is on", async () => {
    const { ctx } = context({}, false);
    vi.mocked(decisionInboxCounterOn).mockResolvedValue(true);

    await run()?.run(ctx);

    expect(vi.mocked(decisionInboxCounterOn).mock.calls[0]?.[1]).toBe(ROOT);
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ counterOn: true }),
    );
  });

  it("refuses with exit 1, the flag error on stderr and nothing run when decision-inbox-counter is malformed", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(decisionInboxCounterOn).mockRejectedValue(
      new FlagError("the local overlay's decision-inbox-counter is malformed"),
    );

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "the local overlay's decision-inbox-counter is malformed\n",
    );
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });
});

describe("decision inbox posts no comment", () => {
  it("reads only the repository name itself, so the command posts no comment: the run's writes are its own", async () => {
    const { ctx } = context({}, false);

    await run()?.run(ctx);

    expect(ghJson).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ghJson).mock.calls[0]?.[1]).toBe("repo view");
  });
});

describe("decision inbox reads the unreadable verdict flag", () => {
  it("hands the run unreadableOn: true while decision-unreadable-verdict is on", async () => {
    const { ctx } = context({}, false);
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(true);

    await run()?.run(ctx);

    expect(vi.mocked(decisionUnreadableVerdictOn).mock.calls[0]?.[1]).toBe(
      ROOT,
    );
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ unreadableOn: true }),
    );
  });

  it("leaves unreadableOn out of the run while the flag is off", async () => {
    const { ctx } = context({}, false);

    await run()?.run(ctx);

    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ unreadableOn: expect.anything() }),
    );
  });
});

describe("decision inbox reads the charter matcher flag", () => {
  it("hands the run charterOn: true while decision-charter-matcher is on", async () => {
    const { ctx } = context({}, false);
    vi.mocked(decisionCharterMatcherOn).mockResolvedValue(true);

    await run()?.run(ctx);

    expect(vi.mocked(decisionCharterMatcherOn).mock.calls[0]?.[1]).toBe(ROOT);
    expect(runDecisionInbox).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ charterOn: true }),
    );
  });
});
