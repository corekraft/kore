import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryPartsOf, type FactoryReadInput } from "./factory-reads.js";
import { hasVerdict } from "./factory-record.js";
import { mainStateOf } from "./main-reading.js";

vi.mock("./factory-record.js", () => ({ hasVerdict: vi.fn() }));
vi.mock("./main-reading.js", () => ({ mainStateOf: vi.fn() }));
vi.mock("./lane-publish.js", () => ({
  hcFailure: (action: string) => `hc could not ${action}`,
}));

const NOW = "2026-03-04T10:00:00.500Z";
const HEAD = "1c0bde3f".repeat(5);
const NONPROD = "https://undercurrent.platform.nonprod.corekraft.ca/api/tiles";
const PROD = "https://undercurrent.platform.corekraft.ca/api/tiles";

const item = (kind: string, number: number) => ({
  title: `invented ${kind} ${number}`,
  url: `https://github.com/corekraft/kore/${kind}/${number}`,
  state: "OPEN",
  labels: { nodes: [{ name: "ready-for-human" }] },
});

const RELEASE = { tagName: "v9.8.0", publishedAt: "2026-03-03T21:00:00Z" };
const TIER = { name: "tier:now-1", issues: { totalCount: 4 } };

const ANSWER = {
  data: {
    repository: {
      defaultBranchRef: { target: { oid: HEAD } },
      latestRelease: RELEASE,
      waitingIssues: { nodes: [item("issues", 7)] },
      waitingPulls: { nodes: [item("pull", 9)] },
      tierLabels: { nodes: [TIER] },
      openPulls: { totalCount: 7 },
    },
    over2h: { issueCount: 2 },
    merged24h: { issueCount: 31 },
  },
};

const PUSH = {
  databaseId: 22,
  status: "completed",
  conclusion: "success",
  updatedAt: "2026-03-04T09:30:00Z",
};
const TERMINALS = [{ id: "t1", state: "live" as const, labels: {}, cwd: "/" }];

const FULL_OF_OLDER_COMMIT = {
  databaseId: 11,
  status: "completed",
  conclusion: "success",
  updatedAt: "2026-03-01T09:00:00Z",
  headSha: "9ade7a11".repeat(5),
};

function listed(
  runs: readonly (typeof PUSH & { headSha?: string })[],
  args: readonly string[],
) {
  const at = args.indexOf("--commit");
  const limit = Number(args[args.indexOf("--limit") + 1]);
  return runs
    .filter((run) => at < 0 || (run.headSha ?? HEAD) === args[at + 1])
    .slice(0, limit);
}

const newestCancelled = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    ...FULL_OF_OLDER_COMMIT,
    databaseId: 100 - i,
    conclusion: "cancelled",
  }));

beforeEach(() => {
  vi.mocked(mainStateOf)
    .mockReset()
    .mockResolvedValue({ state: "red", causes: ["gh cannot."] });
  vi.mocked(hasVerdict).mockImplementation(
    (run) => run.conclusion === "success",
  );
});

interface Fake {
  fullRuns?: (typeof FULL_OF_OLDER_COMMIT)[];
  failing?: "graphql" | "full.yml" | "check.yml";
  silent?: string;
  terminalError?: { message: string };
  answer?: () => Promise<Response>;
}

const up = async () => new Response(JSON.stringify({ seq: 3 }));

function reading(fake: Fake = {}) {
  const calls: string[][] = [];
  const urls: string[] = [];
  const slept: number[] = [];
  const limits: boolean[] = [];
  const timeouts: (number | undefined)[] = [];
  const input: FactoryReadInput = {
    runner: {
      run: async (command, args, options) => {
        calls.push([command, ...args]);
        timeouts.push(options?.timeoutMs);
        const source = args[0] === "api" ? "graphql" : args[5]!;
        const stdout = {
          graphql: JSON.stringify(ANSWER),
          "full.yml": JSON.stringify(listed(fake.fullRuns ?? [], args)),
          "check.yml": JSON.stringify(listed([PUSH], args)),
        }[source]!;
        const failed = fake.failing === source ? 1 : 0;
        const code = fake.silent === source ? 124 : failed;
        return { code, stdout, stderr: "HTTP 502\n" };
      },
    },
    clock: {
      now: () => new Date(NOW),
      sleep: async (ms) => void slept.push(ms),
    },
    terminals: {
      list: async () =>
        fake.terminalError === undefined
          ? TERMINALS
          : { error: { kind: "unavailable", ...fake.terminalError } },
    },
    fetch: async (url, init) => {
      limits.push(init?.signal instanceof AbortSignal);
      urls.push(String(url));
      return (fake.answer ?? up)();
    },
    localHost: "kore-agent-runner",
    root: "/repo",
  };
  const run = () => factoryPartsOf(input);
  return { run, calls, urls, slept, limits, timeouts };
}

describe("the parts of the factory record", () => {
  it("come from one GitHub query, the runs of main, both public names and hc", async () => {
    const reader = reading();

    expect(await reader.run()).toEqual({
      observedAt: NOW,
      main: {
        headSha: HEAD,
        state: "red",
        causes: ["gh cannot."],
        fullRuns: [],
        pushRuns: [PUSH],
      },
      envs: { nonprod: "up", prod: "up" },
      latestRelease: RELEASE,
      waiting: [item("issues", 7), item("pull", 9)],
      totals: {
        openPulls: 7,
        openPullsOver2h: 2,
        merged24h: 31,
        tierLabels: [TIER],
      },
      terminals: TERMINALS,
      localHost: "kore-agent-runner",
    });
    expect(mainStateOf).toHaveBeenCalledWith(
      expect.objectContaining({ root: "/repo" }),
      "corekraft/kore",
      HEAD,
    );
    expect(reader.urls).toEqual([NONPROD, PROD]);
    expect(reader.slept).toEqual([2000, 2000]);
    expect(reader.limits).toEqual([true, true]);
  });

  it("asks only for the labelled items and for the completed runs of main", async () => {
    const reader = reading();

    await reader.run();

    const [query, ...runs] = reader.calls;
    const text = query!.join(" ");
    expect(text.match(/labels: \["ready-for-human"\]/g)).toHaveLength(2);
    expect(text).toContain("is:open created:<2026-03-04T08:00:00Z");
    expect(text).toContain("is:merged merged:>=2026-03-03T10:00:00Z");
    expect(runs.map((call) => call.join(" "))).toEqual(
      ["full.yml", "check.yml --event push"].map(
        (workflow) =>
          `gh run list --repo corekraft/kore --workflow ${workflow} --branch main --status completed --limit 20 --json databaseId,status,conclusion,updatedAt`,
      ),
    );
  });

  it("hold the full run of an older commit of main", async () => {
    const reader = reading({ fullRuns: [FULL_OF_OLDER_COMMIT] });

    expect(await reader.run()).toMatchObject({
      main: { headSha: HEAD, fullRuns: [FULL_OF_OLDER_COMMIT] },
    });
  });

  it.each([
    ["an older run with a verdict", 20, ["20", "1000"]],
    ["the twentieth run", 19, ["20"]],
  ])("hold %s behind %i cancelled runs", async (_case, count, limits) => {
    const fullRuns = [...newestCancelled(count), FULL_OF_OLDER_COMMIT];
    const reader = reading({ fullRuns });

    expect(await reader.run()).toMatchObject({ main: { fullRuns } });
    expect(
      reader.calls
        .filter((call) => call.includes("full.yml"))
        .map((call) => call[call.indexOf("--limit") + 1]),
    ).toEqual(limits);
  });
});

describe("a source of the factory record", () => {
  it.each([
    [
      "unknown",
      "no answer in time",
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    ],
    [
      "unknown",
      "no connection",
      () => Promise.reject(new TypeError("fetch failed")),
    ],
    ["unknown", "status 404", async () => new Response("", { status: 404 })],
    ["unknown", "a page with no seq", async () => new Response("<html>")],
    ["down", "status 503", async () => new Response("", { status: 503 })],
  ])("says an environment is %s on %s", async (state, _case, answer) => {
    const parts = await reading({ answer }).run();

    expect(parts).toMatchObject({ envs: { nonprod: state, prod: state } });
  });

  it.each([
    [
      { failing: "graphql" as const },
      "The GitHub query for the factory record failed: HTTP 502. Run `gh auth status`, then run the command again.",
    ],
    [
      { failing: "check.yml" as const },
      "gh could not list the check.yml runs of main: HTTP 502. Run `gh auth status`, then run the command again.",
    ],
    [
      { terminalError: { message: "hc is not installed" } },
      "hc could not list the terminals",
    ],
  ])("stop when a source fails: %j", async (fake, line) => {
    expect(await reading(fake).run()).toBe(line);
  });
});

describe("a gh call of the factory record that does not answer", () => {
  it("has 60 seconds", async () => {
    const reader = reading();

    await reader.run();

    expect(reader.timeouts).toEqual([60_000, 60_000, 60_000]);
  });

  it.each([
    [
      "graphql",
      "gh did not answer in 60 seconds, so the GitHub query for the factory record has no result. Run `gh auth status`, then run the command again.",
    ],
    [
      "full.yml",
      "gh did not answer in 60 seconds, so the full.yml runs of main are not known. Run `gh auth status`, then run the command again.",
    ],
    [
      "check.yml",
      "gh did not answer in 60 seconds, so the check.yml runs of main are not known. Run `gh auth status`, then run the command again.",
    ],
  ])("is named with its fix: %s", async (silent, line) => {
    expect(await reading({ silent }).run()).toBe(line);
  });
});

describe("the reading of main", () => {
  it("runs its commands, those of the merge gate too, with 60 seconds each", async () => {
    const reader = reading();

    await reader.run();
    const [main] = vi.mocked(mainStateOf).mock.calls[0]!;
    await main.runner.run("gh", ["api", "graphql"]);

    expect(reader.timeouts.at(-1)).toBe(60_000);
  });
});
