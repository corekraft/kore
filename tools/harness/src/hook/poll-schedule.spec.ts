import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSharedPollStamp } from "../ledger/index.js";
import { mainRoot, type CliDeps, type FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { skipFreshPoll } from "./poll-schedule.js";

vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./guard-local-flag.js");
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  readSharedPollStamp: vi.fn(),
}));

const NOW = Date.parse("2026-11-29T10:05:00Z");
const MINUTE = 60_000;
const ROOT = "/main";

const DEPS = {
  fs: { tag: "fs" } as unknown as FileSystem,
  clock: { now: () => new Date(NOW) },
} as unknown as CliDeps;

/** A stamp written this many milliseconds before now. */
const stampAged = (ms: number) => new Date(NOW - ms);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mainRoot).mockResolvedValue(ROOT);
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(readSharedPollStamp).mockResolvedValue(undefined);
});

describe("skipFreshPoll: a session start skips its poll only when poll-schedule is on and the poll is fresh", () => {
  it("skips the background poll when the flag is on and the ledger was polled under ten minutes ago", async () => {
    vi.mocked(readSharedPollStamp).mockResolvedValue(stampAged(MINUTE));

    expect(await skipFreshPoll(DEPS)).toBe(true);
  });

  it("starts the poll when the last stamp is exactly ten minutes old", async () => {
    vi.mocked(readSharedPollStamp).mockResolvedValue(stampAged(10 * MINUTE));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("starts the poll when the last stamp is older than ten minutes", async () => {
    vi.mocked(readSharedPollStamp).mockResolvedValue(stampAged(30 * MINUTE));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("starts the poll when no scheduled poll has stamped the ledger, as after a one-shot poll (#2459)", async () => {
    vi.mocked(readSharedPollStamp).mockResolvedValue(undefined);

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("does not trust a stamp dated after now, so a skewed clock still polls", async () => {
    vi.mocked(readSharedPollStamp).mockResolvedValue(new Date(NOW + MINUTE));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });
});

describe("skipFreshPoll: with the flag off, every start polls as it always has", () => {
  it("starts the poll when poll-schedule is off, even with a fresh stamp", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(readSharedPollStamp).mockResolvedValue(stampAged(MINUTE));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("reads no stamp at all while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);

    await skipFreshPoll(DEPS);

    expect(readSharedPollStamp).not.toHaveBeenCalled();
  });

  it("asks the main checkout's local overlay for the poll-schedule flag", async () => {
    await skipFreshPoll(DEPS);

    expect(localFlagOn).toHaveBeenCalledWith(DEPS.fs, ROOT, "poll-schedule");
  });
});

describe("skipFreshPoll: best effort, so a session start never fails on it", () => {
  it("starts the poll when no main checkout root can be found", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);

    expect(await skipFreshPoll(DEPS)).toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });

  it("starts the poll when the root lookup rejects", async () => {
    vi.mocked(mainRoot).mockRejectedValue(new Error("no git"));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("starts the poll when the stamp cannot be read", async () => {
    vi.mocked(readSharedPollStamp).mockRejectedValue(new Error("EACCES"));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });

  it("starts the poll when reading the flag fails", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("unreadable overlay"));

    expect(await skipFreshPoll(DEPS)).toBe(false);
  });
});
