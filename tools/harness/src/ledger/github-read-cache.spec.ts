import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryGraphql } from "./github-graphql.js";
import { checkOutcome } from "./check-outcome.js";
import { pollReadCache, readCachePath } from "./github-read-cache.js";
import { fakeClock, fakeFileSystem, fakeRunner } from "./ledger-support.js";
import { acquire } from "./poll-lock.js";

vi.mock("./check-outcome.js", () => ({ checkOutcome: vi.fn() }));
vi.mock("./github-graphql.js", () => ({ repositoryGraphql: vi.fn() }));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));

const PATH = "/repo/.kore/state/github-read-cache.json";
const LOCK = `${PATH}.lock`;
const READ_START = "2026-01-02T03:00:00.000Z";

const CHECK_URL = "https://github.com/corekraft/kore/actions/runs/1";

const pull = {
  number: 7,
  headRefOid: "abc123",
  mergeable: "MERGEABLE",
  reviewDecision: "APPROVED",
  labels: { nodes: [{ name: "shape:impl" }] },
  commits: {
    nodes: [
      {
        commit: {
          statusCheckRollup: {
            state: "SUCCESS",
            contexts: {
              totalCount: 2,
              nodes: [
                {
                  name: "check",
                  status: "COMPLETED",
                  conclusion: "SUCCESS",
                  detailsUrl: CHECK_URL,
                },
                { context: "scan", state: "FAILURE", targetUrl: CHECK_URL },
              ],
            },
          },
        },
      },
    ],
  },
};

const issue = {
  number: 9,
  title: "Serve reads from a cache",
  labels: { nodes: [{ name: "ready-for-agent" }] },
};

const answer = (pulls: unknown[], ready: unknown[] = []) => ({
  pulls: { totalCount: pulls.length, nodes: pulls },
  ready: { totalCount: ready.length, nodes: ready },
});

const heldLock = () => ({
  ok: true as const,
  refresh: vi.fn(),
  release: vi.fn().mockResolvedValue(undefined),
});

const deps = () => ({
  runner: fakeRunner(),
  clock: fakeClock(READ_START),
  fs: fakeFileSystem(),
  repo: "corekraft/kore",
  path: PATH,
});

const cacheWrites = (d: ReturnType<typeof deps>) =>
  d.fs.writeFile.mock.calls.filter(([path]) => path === PATH);

const written = (d: ReturnType<typeof deps>) =>
  JSON.parse(cacheWrites(d)[0]?.[1] ?? "{}");

function movingClock() {
  let at = Date.parse(READ_START);
  const clock = {
    now: vi.fn(() => new Date(at)),
    sleep: vi.fn(async (ms: number) => void (at += ms)),
  };
  return { clock, elapse: (ms: number) => (at += ms) };
}

function stampedFs(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const fs = fakeFileSystem();
  fs.exists.mockImplementation(async (path) => files.has(path));
  fs.readFile.mockImplementation(async (path) => files.get(path) ?? "");
  fs.writeFile.mockImplementation(async (p, text) => void files.set(p, text));
  return fs;
}

function recordRequests(clock: ReturnType<typeof movingClock>["clock"]) {
  const sent: number[] = [];
  vi.mocked(repositoryGraphql).mockImplementation(async () => {
    sent.push(clock.now().getTime() - Date.parse(READ_START));
    return answer([pull]);
  });
  return sent;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readCachePath", () => {
  it("names the file in the state directory beside the ledger", () => {
    expect(readCachePath("/repo")).toBe(PATH);
  });
});

describe("pollReadCache writes what GitHub holds", () => {
  it("reads both lists in one batched request, and stamps the file with the time the read started", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(answer([pull], [issue]));

    vi.mocked(checkOutcome)
      .mockReturnValueOnce("pass")
      .mockReturnValueOnce("fail");

    expect((await pollReadCache(d)).ok).toBe(true);
    expect(repositoryGraphql).toHaveBeenCalledTimes(1);
    expect(repositoryGraphql).toHaveBeenCalledWith(
      d.runner,
      expect.any(String),
      "corekraft/kore",
      expect.stringMatching(/pullRequests[\s\S]*issues/),
    );
    expect(d.fs.writeFile).toHaveBeenCalledWith(PATH, expect.any(String));
    expect(written(d)).toEqual({
      polledAt: READ_START,
      repo: "corekraft/kore",
      pulls: [
        {
          number: 7,
          head: "abc123",
          mergeable: "MERGEABLE",
          reviewDecision: "APPROVED",
          checks: "SUCCESS",
          checkRuns: [
            { name: "check", outcome: "pass", url: CHECK_URL },
            { name: "scan", outcome: "fail", url: CHECK_URL },
          ],
          labels: ["shape:impl"],
        },
      ],
      readyIssues: [
        {
          number: 9,
          title: "Serve reads from a cache",
          labels: ["ready-for-agent"],
        },
      ],
    });
  });

  it("reports no checks, not passing checks, for a pull request with no status rollup", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(
      answer([{ ...pull, commits: { nodes: [] } }]),
    );

    await pollReadCache(d);

    expect(written(d).pulls[0].checks).toBeNull();
  });
});

describe("pollReadCache holds the lock", () => {
  it("holds the lock across the read, and releases it after the write", async () => {
    const d = deps();
    const held = heldLock();
    vi.mocked(acquire).mockResolvedValue(held);
    vi.mocked(repositoryGraphql).mockResolvedValue(answer([pull]));

    await pollReadCache(d);

    expect(acquire).toHaveBeenCalledWith(d.fs, d.clock, LOCK);
    expect(held.release.mock.invocationCallOrder[0] ?? 0).toBeGreaterThan(
      d.fs.writeFile.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("reads nothing and writes nothing while another poll holds the lock", async () => {
    const d = deps();
    const message = `Another poll holds ${LOCK}. Wait for it, or delete the file if no poll is running.`;
    vi.mocked(acquire).mockResolvedValue({ ok: false, message });

    expect(await pollReadCache(d)).toEqual({ ok: false, message });
    expect(repositoryGraphql).not.toHaveBeenCalled();
    expect(cacheWrites(d)).toEqual([]);
  });
});

describe("pollReadCache when the poll fails", () => {
  it("leaves the file and its time as they were when GitHub's read fails", async () => {
    const d = deps();
    const held = heldLock();
    vi.mocked(acquire).mockResolvedValue(held);
    const message = "gh read of open pull requests failed: boom.";
    vi.mocked(repositoryGraphql).mockResolvedValue(message);

    expect(await pollReadCache(d)).toEqual({ ok: false, message });
    expect(cacheWrites(d)).toEqual([]);
    expect(held.release).toHaveBeenCalledOnce();
  });

  it("refuses a partial list when GitHub holds more pull requests than it returned", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue({
      pulls: { totalCount: 101, nodes: [pull] },
      ready: { totalCount: 0, nodes: [] },
    });

    expect(await pollReadCache(d)).toEqual({
      ok: false,
      message: expect.stringMatching(/101 open pull requests/),
    });
    expect(cacheWrites(d)).toEqual([]);
  });

  it("writes nothing when GitHub's answer has no count or node list for the pull requests", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue({
      pulls: {},
      ready: { totalCount: 0, nodes: [] },
    });

    expect(await pollReadCache(d)).toEqual({
      ok: false,
      message: expect.stringMatching(/gh auth status/),
    });
    expect(cacheWrites(d)).toEqual([]);
  });

  it("refuses a pull request with no head commit, and says to check gh auth status", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(
      answer([{ ...pull, headRefOid: undefined }]),
    );

    expect(await pollReadCache(d)).toEqual({
      ok: false,
      message: expect.stringMatching(/gh auth status/),
    });
    expect(cacheWrites(d)).toEqual([]);
  });
});

describe("pollReadCache sends at most one request each 10 seconds", () => {
  it("holds each request to 10 seconds after the one before, inside the lock, and sends at once once that gap has passed", async () => {
    const { clock, elapse } = movingClock();
    const d = { ...deps(), clock, fs: stampedFs() };
    const held = heldLock();
    vi.mocked(acquire).mockResolvedValue(held);
    const sent = recordRequests(clock);

    await pollReadCache(d);
    elapse(4_000);
    await pollReadCache(d);
    elapse(10_000);
    await pollReadCache(d);

    expect(sent).toEqual([0, 10_000, 20_000]);
    const waited = clock.sleep.mock.invocationCallOrder[0] ?? 0;
    const second = vi.mocked(acquire).mock.invocationCallOrder[1] ?? 0;
    expect(waited).toBeGreaterThan(second);
    expect(waited).toBeLessThan(held.release.mock.invocationCallOrder[1] ?? 0);
  });

  it("counts a failed read as a request, so the next poll still waits", async () => {
    const { clock, elapse } = movingClock();
    const d = { ...deps(), clock, fs: stampedFs() };
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql)
      .mockResolvedValueOnce("gh read of open pull requests failed: boom.")
      .mockResolvedValueOnce(answer([pull]));

    await pollReadCache(d);
    elapse(3_000);
    await pollReadCache(d);

    expect(clock.sleep).toHaveBeenCalledWith(7_000);
  });

  it("waits at most 10 seconds, even when the stamp says the last request is later than now", async () => {
    const { clock } = movingClock();
    const later = new Date(Date.parse(READ_START) + 60_000).toISOString();
    const stamp = `${PATH}.last-request`;
    const d = { ...deps(), clock, fs: stampedFs({ [stamp]: later }) };
    vi.mocked(acquire).mockResolvedValue(heldLock());
    const sent = recordRequests(clock);

    await pollReadCache(d);

    expect(sent).toEqual([10_000]);
  });
  it("keeps every gap at 10 seconds or more across 20 polls that take no time", async () => {
    const { clock } = movingClock();
    const d = { ...deps(), clock, fs: stampedFs() };
    vi.mocked(acquire).mockResolvedValue(heldLock());
    const sent = recordRequests(clock);

    for (let poll = 0; poll < 20; poll++) {
      await pollReadCache(d);
    }

    expect(sent).toEqual(Array.from({ length: 20 }, (_, i) => i * 10_000));
  });
});
