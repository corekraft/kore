import { describe, expect, it } from "vitest";
import {
  KeepStreams,
  type KeepStreamsResult,
  type StreamHandle,
  type StreamPorts,
} from "./streams.js";

const PR = 10180;
const OTHER_PR = 10181;
const MERGED_PR = 10182;
const NEW_PR = 10183;

interface FakeStream extends StreamHandle {
  pr: number;
  lose(): void;
}

interface FakeWorld {
  flag: boolean;
  flagsAsked: string[];
  open: number[];
  issued: FakeStream[];
  reads: number[];
  failingReads: Set<number>;
  stopped: number[];
  failingStops: Set<number>;
  log: string[];
  ports: StreamPorts;
}

function fakeWorld(
  options: { flag?: boolean; open?: readonly number[] } = {},
): FakeWorld {
  const world: FakeWorld = {
    flag: options.flag ?? true,
    flagsAsked: [],
    open: [...(options.open ?? [PR])],
    issued: [],
    reads: [],
    failingReads: new Set(),
    stopped: [],
    failingStops: new Set(),
    log: [],
    ports: {
      flagOn: async (flag) => {
        world.flagsAsked.push(flag);
        return world.flag;
      },
      openPullRequests: async () => [...world.open],
      open: async (pr) => {
        world.log.push(`open:${pr}`);
        let alive = true;
        const stream: FakeStream = {
          pr,
          alive: () => alive,
          stop: async () => {
            world.stopped.push(pr);
            if (world.failingStops.delete(pr)) {
              throw new Error(`stop failed for ${pr}`);
            }
            alive = false;
          },
          lose: () => {
            alive = false;
          },
        };
        world.issued.push(stream);
        return stream;
      },
      readState: async (pr) => {
        world.log.push(`read:${pr}`);
        if (world.failingReads.delete(pr)) {
          throw new Error(`state read failed for ${pr}`);
        }
        world.reads.push(pr);
      },
    },
  };
  return world;
}

function streamsOf(world: FakeWorld, pr: number): FakeStream[] {
  return world.issued.filter((stream) => stream.pr === pr);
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
      reread: [],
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

  it("reads the state again on the next run when the read fails, and opens no second stream", async () => {
    const world = fakeWorld();
    const keeper = new KeepStreams(world.ports);
    world.failingReads.add(PR);
    await expect(keeper.run()).rejects.toThrow(`state read failed for ${PR}`);

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [],
      reread: [PR],
      kept: [],
      freed: [],
    });
    expect(streamsOf(world, PR)).toHaveLength(1);
    expect(world.reads).toEqual([PR]);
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
      reread: [],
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
      reread: [],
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
      reread: [],
      kept: [PR],
      freed: [MERGED_PR],
    });
    expect(streamsOf(world, MERGED_PR)[0]?.alive()).toBe(false);
  });

  it("keeps a stream whose stop fails, and stops it again on the next run", async () => {
    const world = fakeWorld({ open: [PR, MERGED_PR] });
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    world.open = [PR];
    world.failingStops.add(MERGED_PR);
    await expect(keeper.run()).rejects.toThrow(`stop failed for ${MERGED_PR}`);

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [],
      reread: [],
      kept: [PR],
      freed: [MERGED_PR],
    });
    expect(world.stopped).toEqual([MERGED_PR, MERGED_PR]);
  });

  it("opens no stream for a merged pull request on the runs after it merges", async () => {
    const world = fakeWorld({ open: [PR, MERGED_PR] });
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    world.open = [PR];
    await keeper.run();
    world.log.length = 0;

    await keeper.run();

    expect(world.log).toEqual([]);
    expect(streamsOf(world, MERGED_PR)).toHaveLength(1);
  });
});

describe("KeepStreams does nothing new while the flag is off", () => {
  it("asks for the factory-merge flag by its name before it opens anything", async () => {
    const world = fakeWorld();

    await new KeepStreams(world.ports).run();

    expect(world.flagsAsked).toEqual(["factory-merge"]);
  });

  it("opens and reads nothing while factory-merge is off", async () => {
    const world = fakeWorld({ flag: false, open: [PR, OTHER_PR] });

    const result = await new KeepStreams(world.ports).run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: true,
      reason: "flag-off",
      freed: [],
    });
    expect(world.log).toEqual([]);
  });

  it("stops every held stream when the flag is turned off, and opens none", async () => {
    const world = fakeWorld({ open: [PR, OTHER_PR] });
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    world.flag = false;

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: true,
      reason: "flag-off",
      freed: [PR, OTHER_PR],
    });
    expect(streamsOf(world, PR)[0]?.alive()).toBe(false);
    expect(streamsOf(world, OTHER_PR)[0]?.alive()).toBe(false);
    expect(world.issued).toHaveLength(2);
  });
});

describe("KeepStreams keeps going past a pull request that fails", () => {
  it("gives the other open pull request its stream and its state read when one read keeps failing", async () => {
    const world = fakeWorld({ open: [PR, OTHER_PR] });
    world.failingReads.add(PR);

    await expect(new KeepStreams(world.ports).run()).rejects.toThrow(
      `pull request ${PR}`,
    );

    expect(streamsOf(world, OTHER_PR)).toHaveLength(1);
    expect(world.reads).toEqual([OTHER_PR]);
  });

  it("frees the other closed streams and opens the new pull request when one stop fails", async () => {
    const world = fakeWorld({ open: [PR, OTHER_PR, MERGED_PR] });
    const keeper = new KeepStreams(world.ports);
    await keeper.run();
    world.open = [PR, NEW_PR];
    world.failingStops.add(MERGED_PR);

    await expect(keeper.run()).rejects.toThrow(`pull request ${MERGED_PR}`);

    expect(world.stopped).toEqual([OTHER_PR, MERGED_PR]);
    expect(streamsOf(world, NEW_PR)).toHaveLength(1);

    const result = await keeper.run();

    expect(result).toEqual<KeepStreamsResult>({
      skipped: false,
      started: [],
      restarted: [],
      reread: [],
      kept: [PR, NEW_PR],
      freed: [MERGED_PR],
    });
    expect(world.stopped).toEqual([OTHER_PR, MERGED_PR, MERGED_PR]);
  });
});
