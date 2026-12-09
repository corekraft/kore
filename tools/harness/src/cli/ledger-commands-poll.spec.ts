import { beforeEach, describe, expect, it, vi } from "vitest";
import { isTimestamp } from "../ledger/index.js";
import { mainRoot } from "../runtime/index.js";
import { ledgerCommands } from "./ledger-commands.js";
import {
  GITHUB_EVENT,
  LEDGER_PATH,
  MAIN,
  ctx,
} from "./ledger-command-support.js";
import { pollEveryPeriod } from "./ledger-poll-every.js";
import { pollOnce } from "./ledger-poll-once.js";
import { repoOf } from "./poll-helpers.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(function fakeLedger() {
    return { path: LEDGER_PATH };
  }),
  isTimestamp: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("./poll-helpers.js");
vi.mock("./ledger-poll-once.js");
vi.mock("./ledger-poll-every.js");

const REPO = "corekraft/kore";
const SINCE = "2026-01-05T00:00:00Z";
const poll = (context: ReturnType<typeof ctx>["context"]) =>
  ledgerCommands["poll-github"]?.run(context);

beforeEach(() => {
  vi.mocked(pollEveryPeriod).mockReset();
  vi.mocked(pollOnce).mockReset();
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(repoOf).mockReturnValue(REPO);
  vi.mocked(pollOnce).mockResolvedValue({
    ok: true,
    events: [GITHUB_EVENT, GITHUB_EVENT],
  });
});

describe("ledger poll-github: one poll maps its result to the command's output (#2408)", () => {
  it("polls once and prints the count of events it recorded", async () => {
    const { context, deps } = ctx();

    expect(await poll(context)).toBe(0);
    expect(pollOnce).toHaveBeenCalledTimes(1);
    expect(pollOnce).toHaveBeenCalledWith(
      context,
      { path: LEDGER_PATH },
      REPO,
      undefined,
    );
    expect(pollEveryPeriod).not.toHaveBeenCalled();
    expect(deps.stdout).toHaveBeenCalledWith("recorded 2 github event(s)\n");
  });

  it("passes --since to the poll when one is given", async () => {
    const { context } = ctx({ since: SINCE });

    expect(await poll(context)).toBe(0);
    expect(pollOnce).toHaveBeenCalledWith(
      context,
      { path: LEDGER_PATH },
      REPO,
      SINCE,
    );
  });

  it("prints the events as JSON under --json", async () => {
    const { context, deps } = ctx({}, { json: true });

    expect(await poll(context)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ recorded: 2, events: [GITHUB_EVENT, GITHUB_EVENT], warnings: [] })}\n`,
    );
  });

  it("refuses a malformed --repo before polling", async () => {
    vi.mocked(repoOf).mockReturnValue({ error: 'Invalid --repo "nope".' });
    const { context, deps } = ctx({ repo: "nope" });

    expect(await poll(context)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith('Invalid --repo "nope".\n');
    expect(pollOnce).not.toHaveBeenCalled();
  });

  it("reports the poll's failure message, as JSON with the field under --json", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: false,
      message: "rate limited",
      field: "github",
    });
    const plain = ctx();
    expect(await poll(plain.context)).toBe(1);
    expect(plain.deps.stderr).toHaveBeenCalledWith("rate limited\n");

    const json = ctx({}, { json: true });
    expect(await poll(json.context)).toBe(1);
    expect(json.deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "rate limited", field: "github" })}\n`,
    );
  });

  it("names the field the poll reports, not a fixed one", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: false,
      message: "bad owner",
      field: "config",
    });
    const { context, deps } = ctx({}, { json: true });

    expect(await poll(context)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "bad owner", field: "config" })}\n`,
    );
  });
});

describe("ledger poll-github: --every hands the period to the loop (#2408)", () => {
  it.each(["0", "-5", "1.5", "five", ""])(
    "refuses --every %j before polling, with exit 2",
    async (every) => {
      const { context, deps } = ctx({ every });

      expect(await poll(context)).toBe(2);
      expect(deps.stderr).toHaveBeenCalledWith(
        `Invalid --every "${every}". Use a whole number of seconds, such as 300.\n`,
      );
      expect(pollOnce).not.toHaveBeenCalled();
      expect(pollEveryPeriod).not.toHaveBeenCalled();
    },
  );

  it("refuses --every with --json before polling, as a JSON error that names every", async () => {
    const { context, deps } = ctx({ every: "300" }, { json: true });

    expect(await poll(context)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({
        error:
          "--every prints one plain line per poll and cannot take --json. Drop --json to poll on a period, or drop --every to poll once and print JSON.",
        field: "every",
      })}\n`,
    );
    expect(pollOnce).not.toHaveBeenCalled();
    expect(pollEveryPeriod).not.toHaveBeenCalled();
  });

  it("refuses --every with the reason the loop gives, as exit 1 that names every", async () => {
    vi.mocked(pollEveryPeriod).mockResolvedValue("start the bundle");
    const { context, deps } = ctx({ every: "300" });

    expect(await poll(context)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("start the bundle\n");
  });

  it("gives the loop the context, the ledger, the repo, --since and the period in milliseconds", async () => {
    const { context } = ctx({ every: "300", since: SINCE });

    expect(await poll(context)).toBe(0);
    expect(pollEveryPeriod).toHaveBeenCalledWith(
      context,
      { path: LEDGER_PATH },
      REPO,
      SINCE,
      300_000,
    );
    expect(pollOnce).not.toHaveBeenCalled();
  });
});

describe("ledger poll-github: a poll that read a listing only in part (#2481)", () => {
  it("prints each warning of a poll that succeeded to stderr, and still exits 0", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: true,
      events: [GITHUB_EVENT],
      warnings: [
        "comments reached back only to T1",
        "events reached back only to T2",
      ],
    });
    const { context, deps } = ctx();

    expect(await poll(context)).toBe(0);
    expect(deps.stdout.mock.calls).toEqual([["recorded 1 github event(s)\n"]]);
    expect(deps.stderr.mock.calls).toEqual([
      ["warning: comments reached back only to T1\n"],
      ["warning: events reached back only to T2\n"],
    ]);
  });

  it("under --json, puts each warning in the payload beside the events, prints no plain warning line, and still exits 0", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: true,
      events: [GITHUB_EVENT],
      warnings: ["comments reached back only to T1"],
    });
    const { context, deps } = ctx({}, { json: true });

    expect(await poll(context)).toBe(0);
    expect(deps.stdout.mock.calls).toEqual([
      [
        `${JSON.stringify({ recorded: 1, events: [GITHUB_EVENT], warnings: ["comments reached back only to T1"] })}\n`,
      ],
    ]);
    expect(deps.stderr).not.toHaveBeenCalled();
  });
});
