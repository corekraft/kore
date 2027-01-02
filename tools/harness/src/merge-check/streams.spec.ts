import { describe, expect, it, vi } from "vitest";
import {
  KeepStreams,
  type KeepStreamsResult,
  type StreamHandle,
  type StreamPorts,
} from "./streams.js";

const PR = 10180;
const OTHER_PR = 10181;
const MERGED_PR = 10182;

interface FakeStream extends StreamHandle {
  lose(): void;
}

function fakeStream(): FakeStream {
  let alive = true;
  return {
    alive: () => alive,
    stop: vi.fn(async () => {
      alive = false;
    }),
    lose: () => {
      alive = false;
    },
  };
}

interface FakeWorld {
  flag: boolean;
  open: number[];
  issued: { pr: number; stream: FakeStream }[];
  reads: number[];
  log: string[];
  ports: StreamPorts;
}

function fakeWorld(
  options: { flag?: boolean; open?: readonly number[] } = {},
): FakeWorld {
  const world: FakeWorld = {
    flag: options.flag ?? true,
    open: [...(options.open ?? [PR])],
    issued: [],
    reads: [],
    log: [],
    ports: {
      flagOn: async () => world.flag,
      openPullRequests: async () => [...world.open],
      open: async (pr) => {
        world.log.push(`open:${pr}`);
        const stream = fakeStream();
        world.issued.push({ pr, stream });
        return stream;
      },
      readState: async (pr) => {
        world.log.push(`read:${pr}`);
        world.reads.push(pr);
      },
    },
  };
  return world;
}

function streamsOf(world: FakeWorld, pr: number): FakeStream[] {
  return world.issued
    .filter((entry) => entry.pr === pr)
    .map((entry) => entry.stream);
}

describe("KeepStreams starts a stopped stream again", () => {
  it("starts a stopped stream again and reads the state one time", async () => {
    const world = fakeWorld();
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    expect(streamsOf(world, PR)).toHaveLength(1);

    streamsOf(world, PR)[0]?.lose();
    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [PR],
      kept: [],
      freed: [],
    });
    expect(streamsOf(world, PR)).toHaveLength(2);
    expect(world.reads).toEqual([PR, PR]);
  });

  it("opens the stream before it reads the state, so no change falls between the two", async () => {
    const world = fakeWorld();
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    streamsOf(world, PR)[0]?.lose();
    world.log.length = 0;

    await keeper.run();

    expect(world.log).toEqual([`open:${PR}`, `read:${PR}`]);
  });
});

describe("KeepStreams keeps one stream for each open pull request", () => {
  it("opens one stream for each open pull request the first time it runs", async () => {
    const world = fakeWorld({ open: [PR, OTHER_PR] });
    const result = await new KeepStreams(world.ports).run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [PR, OTHER_PR],
      restarted: [],
      kept: [],
      freed: [],
    });
  });

  it("keeps a live stream and opens no second one for the same pull request", async () => {
    const world = fakeWorld();
    const keeper = new KeepStreams(world.ports);
    await keeper.run();

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [],
      kept: [PR],
      freed: [],
    });
    expect(streamsOf(world, PR)).toHaveLength(1);
  });

  it("keeps one stream when two runs start at the same time", async () => {
    const world = fakeWorld();
    const keeper = new KeepStreams(world.ports);

    await Promise.all([keeper.run(), keeper.run()]);

    expect(streamsOf(world, PR)).toHaveLength(1);
  });
});

describe("KeepStreams frees the stream of a pull request that is no longer open", () => {
  it("stops the stream of a merged pull request and frees it", async () => {
    const world = fakeWorld({ open: [PR, MERGED_PR] });
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    world.open = [PR];

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [],
      kept: [PR],
      freed: [MERGED_PR],
    });
    expect(streamsOf(world, MERGED_PR)[0]?.alive()).toBe(false);
  });

  it("opens no stream for a merged pull request", async () => {
    const world = fakeWorld({ open: [PR] });
    await new KeepStreams(world.ports).run();

    expect(streamsOf(world, MERGED_PR)).toEqual([]);
  });
});

describe("KeepStreams does nothing while the flag is off", () => {
  it("opens and reads nothing while factory-merge is off", async () => {
    const world = fakeWorld({ flag: false, open: [PR, OTHER_PR] });

    const result = await new KeepStreams(world.ports).run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: true,
      reason: "flag-off",
    });
    expect(world.log).toEqual([]);
  });
});
