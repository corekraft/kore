import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryGraphql } from "./github-graphql.js";
import { pollReadCache, readCachePath } from "./github-read-cache.js";
import { fakeClock, fakeFileSystem, fakeRunner } from "./ledger-support.js";
import { acquire } from "./poll-lock.js";

vi.mock("./github-graphql.js", () => ({ repositoryGraphql: vi.fn() }));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));

const PATH = "/repo/.kore/state/github-read-cache.json";
const LOCK = `${PATH}.lock`;
const READ_START = "2026-01-02T03:00:00.000Z";

const pull = {
  number: 7,
  headRefOid: "abc123",
  mergeable: "MERGEABLE",
  reviewDecision: "APPROVED",
  labels: { nodes: [{ name: "shape:impl" }] },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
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

const written = (d: ReturnType<typeof deps>) =>
  JSON.parse(d.fs.writeFile.mock.calls[0]?.[1] ?? "{}");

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
    expect(d.fs.writeFile).not.toHaveBeenCalled();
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
    expect(d.fs.writeFile).not.toHaveBeenCalled();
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
    expect(d.fs.writeFile).not.toHaveBeenCalled();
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
    expect(d.fs.writeFile).not.toHaveBeenCalled();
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
    expect(d.fs.writeFile).not.toHaveBeenCalled();
  });
});
