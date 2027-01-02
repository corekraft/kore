import { describe, expect, it, vi } from "vitest";
import {
  StartReview,
  type StartedReview,
  type StartReviewPorts,
} from "./start-review.js";

const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);
const PR = 42;

function oneAtATime(): StartReviewPorts["exclusive"] {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(_pr: number, work: () => Promise<T>) => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
}

function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

function settle() {
  return new Promise<void>((done) => setTimeout(done, 0));
}

function recordingPorts(hold: () => Promise<void>) {
  const state: { current: string; recorded?: StartedReview } = {
    current: HEAD_A,
  };
  const launches: string[] = [];
  const stops: string[] = [];
  const ports: StartReviewPorts = {
    exclusive: oneAtATime(),
    flagOn: () => Promise.resolve(true),
    currentHead: () => Promise.resolve(state.current),
    lastStarted: () => Promise.resolve(state.recorded),
    stop: (_pr, review) => {
      stops.push(review.head);
      return Promise.resolve();
    },
    start: async (_pr, head) => {
      launches.push(head);
      await hold();
      state.recorded = { head };
    },
  };
  return { ports, state, launches, stops };
}

function portsWith(
  options: { flag?: boolean; last?: StartedReview; current?: string } = {},
) {
  return {
    exclusive: oneAtATime(),
    flagOn: vi
      .fn<StartReviewPorts["flagOn"]>()
      .mockResolvedValue(options.flag ?? true),
    currentHead: vi
      .fn<StartReviewPorts["currentHead"]>()
      .mockResolvedValue(options.current ?? HEAD_A),
    lastStarted: vi
      .fn<StartReviewPorts["lastStarted"]>()
      .mockResolvedValue(options.last),
    stop: vi.fn<StartReviewPorts["stop"]>().mockResolvedValue(undefined),
    start: vi.fn<StartReviewPorts["start"]>().mockResolvedValue(undefined),
  };
}

describe("starting the review at a push", () => {
  it("starts one review for the commit that was pushed", async () => {
    const ports = portsWith();

    const result = await new StartReview(ports).run(PR, HEAD_A);

    expect(ports.start).toHaveBeenCalledExactlyOnceWith(PR, HEAD_A);
    expect(result).toEqual({
      started: true,
      pr: PR,
      head: HEAD_A,
      stopped: undefined,
    });
  });

  it("starts nothing and reads no review while factory-merge is off", async () => {
    const ports = portsWith({ flag: false });

    const result = await new StartReview(ports).run(PR, HEAD_A);

    expect(ports.lastStarted).not.toHaveBeenCalled();
    expect(ports.stop).not.toHaveBeenCalled();
    expect(ports.start).not.toHaveBeenCalled();
    expect(result).toEqual({
      started: false,
      reason: "flag-off",
      pr: PR,
      head: HEAD_A,
    });
  });

  it("stops the review of the old commit before it starts the review of the new push", async () => {
    const ports = portsWith({ last: { head: HEAD_A }, current: HEAD_B });

    const result = await new StartReview(ports).run(PR, HEAD_B);

    expect(ports.stop).toHaveBeenCalledExactlyOnceWith(PR, { head: HEAD_A });
    expect(ports.start).toHaveBeenCalledExactlyOnceWith(PR, HEAD_B);
    expect(ports.stop.mock.invocationCallOrder[0]).toBeLessThan(
      ports.start.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(result).toEqual({
      started: true,
      pr: PR,
      head: HEAD_B,
      stopped: HEAD_A,
    });
  });

  it("starts no second review for a commit that already has one", async () => {
    const ports = portsWith({ last: { head: HEAD_A } });

    const result = await new StartReview(ports).run(PR, HEAD_A);

    expect(ports.stop).not.toHaveBeenCalled();
    expect(ports.start).not.toHaveBeenCalled();
    expect(result).toEqual({
      started: false,
      reason: "already-started",
      pr: PR,
      head: HEAD_A,
    });
  });
});

describe("starting the review at a push: late calls and retries", () => {
  it("refuses a late call for a head the pull request has moved past, and stops and starts nothing", async () => {
    const ports = portsWith({ last: { head: HEAD_B }, current: HEAD_B });

    const result = await new StartReview(ports).run(PR, HEAD_A);

    expect(ports.currentHead).toHaveBeenCalledExactlyOnceWith(PR);
    expect(ports.stop).not.toHaveBeenCalled();
    expect(ports.start).not.toHaveBeenCalled();
    expect(result).toEqual({
      started: false,
      reason: "stale-head",
      pr: PR,
      head: HEAD_A,
      current: HEAD_B,
    });
  });

  it("starts the review on a retry after its start rejected once", async () => {
    const recorded: string[] = [];
    let launches = 0;
    const ports: StartReviewPorts = {
      exclusive: oneAtATime(),
      flagOn: () => Promise.resolve(true),
      currentHead: () => Promise.resolve(HEAD_A),
      lastStarted: () => {
        const head = recorded.at(-1);
        return Promise.resolve(head === undefined ? undefined : { head });
      },
      stop: () => Promise.resolve(),
      start: (_pr, head) => {
        launches += 1;
        if (launches === 1) {
          return Promise.reject(new Error("the launch failed"));
        }
        recorded.push(head);
        return Promise.resolve();
      },
    };

    await expect(new StartReview(ports).run(PR, HEAD_A)).rejects.toThrow(
      "the launch failed",
    );
    const retry = await new StartReview(ports).run(PR, HEAD_A);

    expect(launches).toBe(2);
    expect(retry).toEqual({
      started: true,
      pr: PR,
      head: HEAD_A,
      stopped: undefined,
    });
  });
});

describe("starting the review at a push: overlapping calls", () => {
  it("starts one review when a second call for the same head arrives while the first start is pending", async () => {
    const launch = gate();
    const { ports, launches } = recordingPorts(() => launch.wait);

    const first = new StartReview(ports).run(PR, HEAD_A);
    await vi.waitFor(() => expect(launches).toEqual([HEAD_A]));
    const second = new StartReview(ports).run(PR, HEAD_A);
    await settle();
    launch.open();
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(launches).toEqual([HEAD_A]);
    expect(firstResult).toEqual({
      started: true,
      pr: PR,
      head: HEAD_A,
      stopped: undefined,
    });
    expect(secondResult).toEqual({
      started: false,
      reason: "already-started",
      pr: PR,
      head: HEAD_A,
    });
  });

  it("stops the pending review of the old head before it starts the review of the new push", async () => {
    const launch = gate();
    const { ports, state, launches, stops } = recordingPorts(() => launch.wait);

    const first = new StartReview(ports).run(PR, HEAD_A);
    await vi.waitFor(() => expect(launches).toEqual([HEAD_A]));
    state.current = HEAD_B;
    const second = new StartReview(ports).run(PR, HEAD_B);
    await settle();
    launch.open();
    await Promise.all([first, second]);

    expect(stops).toEqual([HEAD_A]);
    expect(launches).toEqual([HEAD_A, HEAD_B]);
  });
});
