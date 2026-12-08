import { describe, expect, it, vi } from "vitest";
import { listenForHooks } from "./serve-listen.js";
import {
  fakeConnection,
  fakeNet,
  owned,
  settle,
} from "./serve-listen-support.js";

describe("hook server backlog", () => {
  it("drops a request its client has stopped waiting for, without running it", async () => {
    const { net, connect } = fakeNet();
    const answer = vi.fn(() =>
      Promise.resolve({ reply: "late", close: false }),
    );
    const io = {
      ...owned(),
      now: vi.fn().mockReturnValueOnce(0).mockReturnValue(2000),
    };
    await listenForHooks({ socket: "s", net, answer, ...io });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("end");
    await settle();
    expect(answer).not.toHaveBeenCalled();
    expect(connection.written).toEqual([]);
    expect(connection.destroy).toHaveBeenCalledTimes(1);
  });

  it("answers a request taken up before its client's wait runs out", async () => {
    const { net, connect } = fakeNet();
    const answer = vi.fn(() => Promise.resolve({ reply: "R", close: false }));
    const io = {
      ...owned(),
      now: vi.fn().mockReturnValueOnce(0).mockReturnValue(1999),
    };
    await listenForHooks({ socket: "s", net, answer, ...io });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("end");
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(connection.written).toEqual(["R"]);
  });
});

describe("hook server backlog behind a slow request", () => {
  it("drops a queued request that waited behind a slow one past its client's wait, and answers the next fresh one", async () => {
    const { net, connect } = fakeNet();
    let clock = 0;
    const finish: Array<() => void> = [];
    const answer = vi.fn(
      () =>
        new Promise<{ reply: string; close: boolean }>((resolve) => {
          finish.push(() => resolve({ reply: "done", close: false }));
        }),
    );
    await listenForHooks({
      socket: "s",
      net,
      answer,
      ...owned(),
      now: () => clock,
    });
    const slow = fakeConnection();
    const waiting = fakeConnection();
    connect(slow);
    slow.emit("end");
    connect(waiting);
    waiting.emit("end");
    await settle();
    clock = 2500;
    finish[0]?.();
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(waiting.destroy).toHaveBeenCalledTimes(1);
    const fresh = fakeConnection();
    connect(fresh);
    fresh.emit("end");
    await settle();
    finish[1]?.();
    await settle();
    expect(answer).toHaveBeenCalledTimes(2);
    expect(fresh.written).toEqual(["done"]);
  });
});
