import { beforeEach, describe, expect, it, vi } from "vitest";
import { runDecisionInbox } from "../decision/index.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import {
  DRY_RUN,
  INBOX,
  WRITTEN,
  arrangeDefaults,
  ok,
} from "./decision-inbox-commands-support.js";
import { DIGEST, SINCE, context } from "./decision-two-way-digest-support.js";

// The command is the unit, as in decision-inbox-commands.spec.ts: the run, the ledger, the gh reads and the digest's
// reads are mocked, so each test asserts what the command prints, and what it refuses with, for the run's outcome.
// The flag module stays real for its error class.

vi.mock("../decision/index.js", () => ({
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  heldLines: vi.fn(),
  runDecisionInbox: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const run = () => decisionInboxCommands["inbox"];

beforeEach(() => {
  arrangeDefaults();
});

describe("decision inbox prints what the run rendered", () => {
  it("prints the inbox and the folded digest, then that they were written, as one exact text", async () => {
    const { ctx, deps } = context({}, false);

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(deps.stdout).toHaveBeenCalledTimes(1);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${INBOX}\n${DIGEST.text}\n${WRITTEN}`,
    );
  });

  it("says on a dry run that nothing was written", async () => {
    const { ctx, deps } = context({ "dry-run": true }, false);
    vi.mocked(runDecisionInbox).mockResolvedValue(ok(false));

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${INBOX}\n${DIGEST.text}\n${DRY_RUN}`,
    );
  });
});

describe("decision inbox prints one JSON object under --json", () => {
  it("with the re-check off, prints main's exact object: the dry-run flag, whether it was written, the window, the inbox and the digest's model, and no held key", async () => {
    const { ctx, deps } = context({}, true);

    await run()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledTimes(1);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        dryRun: false,
        written: true,
        since: SINCE,
        inbox: INBOX,
        digest: DIGEST.model,
      })}\n`,
    );
  });
});

describe("decision inbox refuses a failed run without writing", () => {
  it("prints a refused run's message on stderr, exits 1 and prints nothing on stdout", async () => {
    const { ctx, deps } = context({}, false);
    vi.mocked(runDecisionInbox).mockResolvedValue({
      ok: false,
      error: "gh issue view failed for issue #1923: not found",
    });

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "gh issue view failed for issue #1923: not found\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("prints the refusal as a JSON object first under --json", async () => {
    const { ctx, deps } = context({}, true);
    vi.mocked(runDecisionInbox).mockResolvedValue({
      ok: false,
      error: "the inbox time is not an ISO 8601 time",
    });

    await run()?.run(ctx);

    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "the inbox time is not an ISO 8601 time" })}\nthe inbox time is not an ISO 8601 time\n`,
    );
  });
});
