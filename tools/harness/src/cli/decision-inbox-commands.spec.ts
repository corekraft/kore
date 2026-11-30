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

// The command is the unit: the decision inbox run, the ledger, the gh repository read, the owner's login,
// the two-way check and the digest's reads are mocked, so each test asserts what the command reads and
// hands the run, and what it prints or refuses. The run's own writes are its spec's (decision/inbox.spec.ts).

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./decision-two-way-digest-reads.js");
vi.mock("./ledger-commands.js");
vi.mock("./poll-helpers.js");

const LEDGER = { list: vi.fn() };
const ROOT = "/repo";
const INBOX = "Open owner decisions: 1";
const WRITTEN =
  "Wrote the decision inbox and the two-way digest into the owner-items issue.\n";
const DRY_RUN = "Dry run: nothing written.\n";

const run = () => decisionInboxCommands["inbox"];

const ok = (written: boolean) => ({
  ok: true as const,
  run: { since: SINCE, inbox: INBOX, digest: DIGEST, held: [], written },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(decisionInboxRecheckOn).mockResolvedValue(false);
  vi.mocked(heldLines).mockReturnValue("");
  vi.mocked(runDecisionInbox).mockResolvedValue(ok(true));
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
      dryRun: false,
      readDigest: expect.any(Function),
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

describe("decision inbox posts no comment", () => {
  it("reads only the repository name itself, so the command posts no comment: the run's writes are its own", async () => {
    const { ctx } = context({}, false);

    await run()?.run(ctx);

    expect(ghJson).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ghJson).mock.calls[0]?.[1]).toBe("repo view");
  });
});
