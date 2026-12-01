import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Source } from "../ledger/index.js";
import { githubWaits, time } from "./github-waits.js";
import { unstampedSpawns } from "./idea-metrics.js";
import { inWindow, scopeOf, windowOf } from "./scope.js";
import { Tally } from "./tally.js";
import { newLife } from "./toil.js";
import {
  SCOPE,
  WINDOW,
  cover,
  coverIdea,
  ev,
  fakeLife,
  fakeTally,
  run,
  writer,
} from "./report-support.js";

// A pane's pane.finished closes its life when the terminal watch wrote it (#2785); a herdr one does not.
vi.mock("./github-waits.js");
vi.mock("./idea-metrics.js");
vi.mock("./select.js");
vi.mock("./scope.js");
vi.mock("./tally.js");
vi.mock("./toil.js");

const finish = (ms: number, source: Source) =>
  ev(ms, "pane.finished", { source, pane: "x-writer" });

beforeEach(() => {
  vi.mocked(scopeOf).mockReturnValue(SCOPE);
  vi.mocked(windowOf).mockReturnValue(WINDOW);
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(inWindow).mockReturnValue(true);
  vi.mocked(newLife).mockReturnValue(fakeLife());
  cover(new Map());
  vi.mocked(unstampedSpawns).mockReturnValue({ total: 0, withReason: 0 });
});

describe("buildReport closes a pane's life at a terminal's pane.finished (#2785)", () => {
  it("ends the life at the terminal's pane.finished, so the waiting after it is not charged", () => {
    const tally = fakeTally();
    coverIdea(
      writer(0, "pane.spawned"),
      writer(10, "pane.busy"),
      finish(20, "terminal"),
      writer(30, "pane.waiting"),
      writer(40, "pane.closed"),
    );
    run([]);
    expect(tally.add.mock.calls).toEqual([
      ["write", "activeMs", 0, 10],
      ["write", "activeMs", 10, 20],
    ]);
  });

  it("counts one close for a pane that finishes and then closes, as one life", () => {
    fakeTally();
    coverIdea(
      writer(0, "pane.spawned"),
      finish(10, "terminal"),
      writer(20, "pane.closed"),
    );
    run([]);
    expect(githubWaits).toHaveBeenCalledWith(expect.any(Tally), [], [[0, 10]]);
  });

  it("does not close the life at a herdr pane.finished, which is not a close", () => {
    fakeTally();
    coverIdea(
      writer(0, "pane.spawned"),
      finish(10, "herdr"),
      writer(20, "pane.closed"),
    );
    run([]);
    expect(githubWaits).toHaveBeenCalledWith(expect.any(Tally), [], [[0, 20]]);
  });
});
