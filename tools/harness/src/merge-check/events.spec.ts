import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  type CheckChange,
  type CheckEvent,
  type CheckStatus,
  type EventsOptions,
  pullRequestEvents,
} from "./events.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const PULL_REQUEST = 10180;
const URL = "https://github.com/corekraft/kore/actions/runs/1001";
const BASE = "/repo";
const fs = {} as FileSystem;

function localOverlayWith(features: Record<string, boolean>): void {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  localOverlayWith({ "factory-merge": true });
});

const finishedUnit: CheckChange = {
  pullRequests: [PULL_REQUEST],
  head: "a1b2c3d",
  name: "unit",
  status: "completed",
  conclusion: "success",
  url: URL,
};

async function* feedOf(
  changes: readonly CheckChange[],
): AsyncGenerator<CheckChange> {
  yield* changes;
}

async function collect(
  overrides: Partial<EventsOptions> = {},
): Promise<CheckEvent[]> {
  const events: CheckEvent[] = [];
  const options: EventsOptions = {
    pullRequest: PULL_REQUEST,
    fs,
    root: BASE,
    changes: feedOf([]),
    ...overrides,
  };
  for await (const event of pullRequestEvents(options)) {
    events.push(event);
  }
  return events;
}

describe("pullRequestEvents gives each change of one pull request's checks", () => {
  it("gives one event for a finished check", async () => {
    const events = await collect({ changes: feedOf([finishedUnit]) });
    expect(events).toEqual([
      {
        pullRequest: PULL_REQUEST,
        head: "a1b2c3d",
        name: "unit",
        status: "completed",
        conclusion: "success",
        url: URL,
      },
    ]);
  });

  it("gives no second event when a finished check is delivered again", async () => {
    const events = await collect({
      changes: feedOf([finishedUnit, finishedUnit]),
    });
    expect(events).toHaveLength(1);
  });

  it("gives no event for an earlier state that the feed delivers after the finished check", async () => {
    const queued: CheckChange = {
      ...finishedUnit,
      status: "queued",
      conclusion: null,
    };
    const running: CheckChange = {
      ...finishedUnit,
      status: "in_progress",
      conclusion: null,
    };
    const events = await collect({
      changes: feedOf([finishedUnit, running, queued]),
    });
    expect(events.map((event) => event.status)).toEqual(["completed"]);
  });

  it("gives an event for each change of a check, in the order the feed gives them", async () => {
    const queued: CheckChange = {
      ...finishedUnit,
      status: "queued",
      conclusion: null,
    };
    const running: CheckChange = {
      ...finishedUnit,
      status: "in_progress",
      conclusion: null,
    };
    const events = await collect({
      changes: feedOf([queued, running, finishedUnit]),
    });
    expect(events.map((event) => event.status)).toEqual([
      "queued",
      "in_progress",
      "completed",
    ]);
  });

  it("gives the same check on a new head as an event of its own", async () => {
    const newHead = { ...finishedUnit, head: "d4e5f6a" };
    const events = await collect({
      changes: feedOf([finishedUnit, newHead]),
    });
    expect(events.map((event) => event.head)).toEqual(["a1b2c3d", "d4e5f6a"]);
  });

  it("gives nothing for an event of another pull request", async () => {
    const otherPullRequest = { ...finishedUnit, pullRequests: [10181] };
    expect(await collect({ changes: feedOf([otherPullRequest]) })).toEqual([]);
  });
});

describe("pullRequestEvents tells each run of a check apart", () => {
  it("gives an event for a rerun of a finished check, which has its own url", async () => {
    const rerun: CheckChange = {
      ...finishedUnit,
      url: "https://github.com/corekraft/kore/actions/runs/1002",
    };
    const events = await collect({
      changes: feedOf([finishedUnit, rerun]),
    });
    expect(events.map((event) => event.url)).toEqual([URL, rerun.url]);
  });
});

describe("pullRequestEvents reads the feed as it arrives, and only when the flag is on", () => {
  it("gives a change as the feed delivers it, without waiting for the feed to end", async () => {
    let release: () => void = () => {};
    const holdOpen = new Promise<void>((resolve) => {
      release = resolve;
    });
    async function* liveFeed(): AsyncGenerator<CheckChange> {
      yield finishedUnit;
      await holdOpen;
    }
    const stream = pullRequestEvents({
      pullRequest: PULL_REQUEST,
      fs,
      root: BASE,
      changes: liveFeed(),
    });
    const first = await stream.next();
    expect(first.value).toMatchObject({ name: "unit", status: "completed" });
    release();
    await stream.return(undefined);
  });

  it("reads no change while the flag is off", async () => {
    localOverlayWith({ "factory-merge": false });
    const reads: string[] = [];
    async function* feed(): AsyncGenerator<CheckChange> {
      reads.push("read");
      yield finishedUnit;
    }
    const events = await collect({ changes: feed() });
    expect(events).toEqual([]);
    expect(reads).toEqual([]);
  });

  it("reads no change when the local overlay does not declare factory-merge", async () => {
    localOverlayWith({});
    const reads: string[] = [];
    async function* feed(): AsyncGenerator<CheckChange> {
      reads.push("read");
      yield finishedUnit;
    }
    const events = await collect({ changes: feed() });
    expect(events).toEqual([]);
    expect(reads).toEqual([]);
  });

  it("refuses a change with a status that is not a check status, and names the ones it accepts", async () => {
    const unknown = { ...finishedUnit, status: "done" as CheckStatus };
    await expect(collect({ changes: feedOf([unknown]) })).rejects.toThrow(
      "queued, in_progress, completed",
    );
  });
});
