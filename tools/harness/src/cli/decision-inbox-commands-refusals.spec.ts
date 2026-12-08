import { beforeEach, describe, expect, it, vi } from "vitest";
import { decisionTwoWayCheckOn, runDecisionInbox } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson } from "../ledger/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { arrangeDefaults } from "./decision-inbox-commands-support.js";
import { context } from "./decision-two-way-digest-support.js";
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

describe("decision inbox refuses a malformed two-way overlay as decision post does", () => {
  it("refuses with exit 1 and nothing written when the local overlay's two-way flag is malformed, and says what to fix", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError(
        "the local overlay is malformed: fix its decision-two-way-check flag, then rerun",
      ),
    );

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "the local overlay is malformed: fix its decision-two-way-check flag, then rerun\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });

  it("prints the refusal as a JSON object first under --json", async () => {
    const { ctx, deps } = context({}, true);
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "the local overlay is malformed" })}\nthe local overlay is malformed\n`,
    );
  });

  it("rethrows an error that is not a flag error, so a crash is never printed as a refusal", async () => {
    const { ctx } = context({}, false);
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(new TypeError("boom"));

    await expect(run()?.run(ctx)).rejects.toThrow("boom");
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });
});

describe("decision inbox refuses before the run reads anything", () => {
  it("refuses when the ledger cannot be opened, so nothing is read or written", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(openLedger).mockResolvedValue({ error: "no harness root" });

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("no harness root\n");
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });

  it("refuses when the repository name cannot be read", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(ghJson).mockResolvedValue("gh repo view failed: no auth");

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("gh repo view failed: no auth\n");
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });

  it("refuses when gh repo view names no repository, so no run reads an empty repository", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(ghJson).mockResolvedValue({});

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "gh repo view printed no nameWithOwner for this checkout, so the decision inbox cannot name its repository. Check gh auth status and the checkout's remote, then rerun.\n",
    );
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });

  it("refuses when the owner's login cannot be read from the harness config", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(ownerLogin).mockResolvedValue({
      error: "harness config is not valid",
    });

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("harness config is not valid\n");
    expect(runDecisionInbox).not.toHaveBeenCalled();
  });
});
