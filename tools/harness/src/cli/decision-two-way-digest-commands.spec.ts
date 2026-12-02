import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderTwoWayDigest,
  twoWayDigestFalls,
  twoWayDigestItems,
} from "../decision/index.js";
import { ghJson, ghList, ghPagesUpTo } from "../ledger/index.js";
import { revertedChanges } from "../flow/index.js";
import { twoWayDigestCommands } from "./decision-two-way-digest-commands.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import {
  DIGEST,
  REPO,
  SINCE,
  OWNER,
  context,
  defaultEvent,
  ledgerEvent,
  ledgerWith,
} from "./decision-two-way-digest-support.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

// The command is the unit: the ledger, the gh reads, the owner's login, the reverts and the digest
// functions are mocked, so each test asserts what the command reads and hands them, what it prints,
// and that it writes nothing. The merges and reverts from GitHub are in decision-two-way-digest-gh.spec.ts.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../flow/index.js");
vi.mock("./ledger-commands.js");
vi.mock("./poll-helpers.js");
vi.mock("./decision-two-way-digest-falls.js");

const run = () => twoWayDigestCommands["two-way-digest"];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(ghList).mockResolvedValue([]);
  vi.mocked(ghPagesUpTo).mockResolvedValue({ entries: [] });
  vi.mocked(revertedChanges).mockReturnValue([]);
  vi.mocked(twoWayDigestItems).mockResolvedValue([]);
  vi.mocked(renderTwoWayDigest).mockReturnValue(DIGEST);
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledgerWith([]).ledger });
  vi.mocked(readFalls).mockResolvedValue([]);
  vi.mocked(twoWayDigestFalls).mockReturnValue([]);
});

describe("decision two-way-digest: the falls of the ladder", () => {
  it("hands the digest the falls the window holds, as the digest reads them", async () => {
    const falls = [
      {
        capability: "kore-x",
        product: "kore",
        rung: "built",
        at: "2026-11-23T09:00:00.000Z",
      },
    ];
    const windowFalls = [
      {
        date: "2026-11-23",
        capability: "kore-x",
        product: "kore",
        rung: "built",
      },
    ];
    vi.mocked(readFalls).mockResolvedValue(falls);
    vi.mocked(twoWayDigestFalls).mockReturnValue(windowFalls);
    const { ctx } = context();

    await run()?.run(ctx);

    expect(vi.mocked(twoWayDigestFalls).mock.calls[0]?.[0]).toEqual({
      since: SINCE,
      falls,
    });
    expect(vi.mocked(renderTwoWayDigest).mock.calls[0]?.[0].falls).toBe(
      windowFalls,
    );
  });

  it("refuses the digest with the ladder's own message and exit 1 when the ladder cannot be read, and prints no digest", async () => {
    const message =
      "gh returned an unreadable answer for issue 2264; rerun the command.";
    vi.mocked(readFalls).mockResolvedValue(message);
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(`${message}\n`);
    expect(deps.stdout).not.toHaveBeenCalled();
    expect(renderTwoWayDigest).not.toHaveBeenCalled();
  });
});

describe("decision two-way-digest: the evidence links", () => {
  it("hands the gatherer the command's runner and repository, so each unasked merge's status is read through it", async () => {
    const { ctx, deps } = context();

    await run()?.run(ctx);

    const handed = vi.mocked(twoWayDigestItems).mock.calls[0]?.[0];
    expect(handed?.runner).toBe(deps.runner);
    expect(handed?.repo).toBe(REPO);
  });

  it("refuses with the gatherer's message and exit 1, and prints no digest, when a status read is refused", async () => {
    const message = `gh api could not read the kore/evidence status on ${"c".repeat(12)} for PR #2362: HTTP 404: Not Found. Check gh auth status, then rerun harness decision two-way-digest --since ${SINCE}.`;
    vi.mocked(twoWayDigestItems).mockResolvedValue(message);
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(`${message}\n`);
    expect(deps.stdout).not.toHaveBeenCalled();
    expect(renderTwoWayDigest).not.toHaveBeenCalled();
  });
});

describe("decision two-way-digest: the window", () => {
  it("refuses a run with no --since, with the usage line and exit 2, and reads nothing", async () => {
    const { ctx, deps } = context({});

    expect(await run()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("--since"),
    );
    expect(openLedger).not.toHaveBeenCalled();
    expect(ghList).not.toHaveBeenCalled();
  });

  it.each(["2026-02-30", "yesterday", "2026-11-2"])(
    "refuses --since %s, which is not a real YYYY-MM-DD day, with exit 2",
    async (since) => {
      const { ctx, deps } = context({ since });

      expect(await run()?.run(ctx)).toBe(2);
      expect(deps.stderr).toHaveBeenCalledWith(
        expect.stringContaining("YYYY-MM-DD"),
      );
      expect(ghList).not.toHaveBeenCalled();
    },
  );

  it("passes the window's day to the digest, which counts from its 00:00 UTC", async () => {
    const { ctx } = context();

    await run()?.run(ctx);

    expect(vi.mocked(twoWayDigestItems).mock.calls[0]?.[0].since).toBe(SINCE);
    expect(vi.mocked(renderTwoWayDigest).mock.calls[0]?.[0].since).toBe(SINCE);
  });
});

describe("decision two-way-digest: defaults from the ledger", () => {
  it("lists each decision that defaulted, leaving out an audit-mode would-default", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      ledger: ledgerWith([
        defaultEvent(2264, "2026-11-24T09:00:00Z"),
        defaultEvent(2265, "2026-11-24T10:00:00Z", true),
      ]).ledger,
    });
    vi.mocked(ghJson).mockResolvedValue({
      title: "Decision: which store",
      labels: [{ name: "product-factory" }],
    });
    const { ctx } = context();

    await run()?.run(ctx);

    const defaults = vi.mocked(twoWayDigestItems).mock.calls[0]?.[0].defaults;
    expect(defaults?.map((d) => d.number)).toEqual([2264]);
    expect(defaults?.[0]).toMatchObject({
      title: "Decision: which store",
      labels: ["product-factory"],
      defaultedAt: "2026-11-24T09:00:00Z",
      overturned: false,
    });
  });

  it("marks a default that an owner action overturned after it took effect", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      ledger: ledgerWith([
        defaultEvent(2264, "2026-11-24T09:00:00Z"),
        ledgerEvent({
          kind: "decision.overturned",
          number: 2264,
          occurredAt: "2026-11-25T09:00:00Z",
        }),
      ]).ledger,
    });
    const { ctx } = context();

    await run()?.run(ctx);

    const defaults = vi.mocked(twoWayDigestItems).mock.calls[0]?.[0].defaults;
    expect(defaults?.[0]?.overturned).toBe(true);
  });

  it("does not mark a default that an owner action overturned before it took effect", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      ledger: ledgerWith([
        defaultEvent(2264, "2026-11-24T09:00:00Z"),
        ledgerEvent({
          kind: "decision.overturned",
          number: 2264,
          occurredAt: "2026-11-23T09:00:00Z",
        }),
      ]).ledger,
    });
    const { ctx } = context();

    await run()?.run(ctx);

    const defaults = vi.mocked(twoWayDigestItems).mock.calls[0]?.[0].defaults;
    expect(defaults?.[0]?.overturned).toBe(false);
  });

  it("writes nothing to the ledger", async () => {
    const ledger = ledgerWith([defaultEvent(2264, "2026-11-24T09:00:00Z")]);
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { ctx } = context();

    await run()?.run(ctx);

    expect(ledger.record).not.toHaveBeenCalled();
  });
});

describe("decision two-way-digest: the output", () => {
  it("prints the digest text", async () => {
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(`${DIGEST.text}\n`);
  });

  it("prints the digest model as one JSON object under --json", async () => {
    const { ctx, deps } = context({ since: SINCE }, true);

    expect(await run()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify(DIGEST.model)}\n`,
    );
  });

  it("makes no gh write: no gh call creates, comments, edits, closes or merges", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      ledger: ledgerWith([defaultEvent(2264, "2026-11-24T09:00:00Z")]).ledger,
    });
    const { ctx, deps } = context();

    await run()?.run(ctx);

    const verbs = [
      ...vi.mocked(ghJson).mock.calls,
      ...vi.mocked(ghList).mock.calls,
      ...vi.mocked(ghPagesUpTo).mock.calls,
    ].map((call) => (Array.isArray(call[2]) ? call[2].join(" ") : call[2]));
    expect(verbs.join("\n")).not.toMatch(
      /\b(create|comment|edit|close|merge)\b/,
    );
    expect(deps.runner.run).not.toHaveBeenCalled();
  });
});
