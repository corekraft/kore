import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryGraphql } from "./github-graphql.js";
import { checkOutcome } from "./check-outcome.js";
import { pollReadCache } from "./github-read-cache.js";
import { fakeClock, fakeFileSystem, fakeRunner } from "./ledger-support.js";
import { acquire } from "./poll-lock.js";

vi.mock("./check-outcome.js", () => ({ checkOutcome: vi.fn() }));
vi.mock("./github-graphql.js", () => ({ repositoryGraphql: vi.fn() }));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));

const PATH = "/repo/.kore/state/github-read-cache.json";
const CHECK_URL = "https://github.com/corekraft/kore/actions/runs/1";

const withChecks = (contexts: unknown) => ({
  number: 7,
  headRefOid: "abc123",
  mergeable: "MERGEABLE",
  reviewDecision: null,
  labels: { nodes: [] },
  commits: {
    nodes: [{ commit: { statusCheckRollup: { state: "PENDING", contexts } } }],
  },
});

const answer = (pulls: unknown[]) => ({
  pulls: { totalCount: pulls.length, nodes: pulls },
  ready: { totalCount: 0, nodes: [] },
});

const heldLock = () => ({
  ok: true as const,
  refresh: vi.fn(),
  release: vi.fn().mockResolvedValue(undefined),
});

const deps = () => ({
  runner: fakeRunner(),
  clock: fakeClock("2026-01-02T03:00:00.000Z"),
  fs: fakeFileSystem(),
  repo: "corekraft/kore",
  path: PATH,
});

const written = (d: ReturnType<typeof deps>) =>
  JSON.parse(
    d.fs.writeFile.mock.calls.find(([path]) => path === PATH)?.[1] ?? "{}",
  );

beforeEach(() => {
  vi.resetAllMocks();
});

describe("pollReadCache reads each check's outcome", () => {
  it("reports a check that is still running as pending, never as passing", async () => {
    const d = deps();
    vi.mocked(checkOutcome).mockReturnValue("pending");
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(
      answer([
        withChecks({
          totalCount: 1,
          nodes: [
            {
              name: "coverage",
              status: "IN_PROGRESS",
              conclusion: null,
              detailsUrl: CHECK_URL,
            },
          ],
        }),
      ]),
    );

    await pollReadCache(d);

    expect(written(d).pulls[0].checkRuns).toEqual([
      { name: "coverage", outcome: "pending", url: CHECK_URL },
    ]);
  });

  it("asks GitHub for each check's name, conclusion and URL in the same request", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(answer([]));

    await pollReadCache(d);

    expect(repositoryGraphql).toHaveBeenCalledWith(
      d.runner,
      expect.any(String),
      "corekraft/kore",
      expect.stringMatching(/contexts[\s\S]*conclusion[\s\S]*detailsUrl/),
    );
  });

  it("refuses a pull request whose checks GitHub cut short, and writes nothing", async () => {
    const d = deps();
    vi.mocked(acquire).mockResolvedValue(heldLock());
    vi.mocked(repositoryGraphql).mockResolvedValue(
      answer([withChecks({ totalCount: 101, nodes: [] })]),
    );

    expect(await pollReadCache(d)).toEqual({
      ok: false,
      message: expect.stringMatching(/PR #7 has 101 checks.*Split/),
    });
    expect(d.fs.writeFile.mock.calls.filter(([p]) => p === PATH)).toEqual([]);
  });
});
