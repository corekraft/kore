import { describe, expect, it, vi } from "vitest";
import {
  StartReview,
  type StartedReview,
  type StartReviewPorts,
} from "./start-review.js";

const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);
const PR = 42;

function portsWith(options: { flag?: boolean; last?: StartedReview } = {}) {
  return {
    flagOn: vi
      .fn<StartReviewPorts["flagOn"]>()
      .mockResolvedValue(options.flag ?? true),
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
    const ports = portsWith({ last: { head: HEAD_A } });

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
