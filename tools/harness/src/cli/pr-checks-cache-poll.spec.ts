import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollAttemptPath } from "../ledger/index.js";
import { settle } from "./pr-checks.js";
import { POLL_IN_FLIGHT_MS, readCachedChecks } from "./pr-checks-cache.js";

vi.mock("../runtime/main-root.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./read-cache-flag.js", () => ({ readCacheOn: vi.fn() }));
vi.mock("./pr-checks.js", () => ({ settle: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  pollAttemptPath: vi.fn(),
  readCachePath: vi.fn(),
}));

const NOW = Date.parse("2026-01-02T03:00:00.000Z");
const PATH = "/main/.kore/state/cache.json";

const at = (msBefore: number) => new Date(NOW - msBefore).toISOString();

function readWithAttempt(attempt: string) {
  const files = new Map([
    [
      PATH,
      JSON.stringify({
        polledAt: at(25_000),
        repo: "corekraft/kore",
        pulls: [{ number: 7, head: "abc123", checkRuns: [] }],
      }),
    ],
    [`${PATH}.last-request`, attempt],
  ]);
  return readCachedChecks(
    {
      fs: {
        exists: vi.fn(async (path: string) => files.has(path)),
        readFile: vi.fn(async (path: string) => files.get(path) ?? ""),
      },
      clock: { now: () => new Date(NOW), sleep: vi.fn() },
    },
    { path: PATH, repo: "corekraft/kore", pr: 7 },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pollAttemptPath).mockImplementation(
    (path) => `${path}.last-request`,
  );
  vi.mocked(settle).mockReturnValue({
    state: "pending",
    checks: [],
    failed: [],
    pending: [],
  });
});

describe("the reader serves the last read while the next poll runs", () => {
  it("serves a fresh read while a newer poll is in flight, so waiting sessions do not all read GitHub", async () => {
    expect((await readWithAttempt(at(5_000))).ok).toBe(true);
    expect((await readWithAttempt(at(POLL_IN_FLIGHT_MS))).ok).toBe(true);
  });
});

describe("the reader refuses a poll it cannot trust, so the wait reads GitHub directly", () => {
  it("refuses a read that a failed poll followed, once that poll has run too long to be in flight", async () => {
    expect(await readWithAttempt(at(POLL_IN_FLIGHT_MS + 1))).toEqual({
      ok: false,
      warning: expect.stringMatching(
        /poll of GitHub started .* gh auth status/,
      ),
    });
  });

  it("refuses a poll attempt stamp that is later than now, or that it cannot read", async () => {
    expect((await readWithAttempt(at(-1_000))).ok).toBe(false);
    expect(await readWithAttempt("not a time")).toEqual({
      ok: false,
      warning: expect.stringMatching(/harness ledger poll-read-cache/),
    });
  });
});
