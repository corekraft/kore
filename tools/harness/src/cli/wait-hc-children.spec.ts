import { beforeEach, describe, expect, it, vi } from "vitest";
import { withPause, type Pause } from "./wait-hc-children.js";
import { pollPause } from "./wait-pause.js";

vi.mock("./wait-pause.js", () => ({
  pollPause: vi.fn(),
}));

const T0 = Date.parse("2026-01-02T03:04:05.000Z");
const PLACE = { root: "/repo", repo: "corekraft/kore" };

function clockAt() {
  let elapsed = 0;
  const sleep = vi.fn((ms: number) => {
    elapsed += ms;
    return Promise.resolve();
  });
  return { clock: { now: () => new Date(T0 + elapsed), sleep }, sleep };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("withPause: the wait runs on the checks' poll interval", () => {
  it("runs the wait on the pause pollPause gives, for a pull request target", async () => {
    const { clock } = clockAt();
    const pause = vi.fn(async () => false);
    vi.mocked(pollPause).mockReturnValue(pause);
    const run = vi.fn(async (_pause: Pause) => 0);
    const deps = { clock };

    expect(await withPause(deps, { prs: [5], ideas: 0 }, PLACE, run)).toBe(0);
    expect(pollPause).toHaveBeenCalledExactlyOnceWith(clock);
    expect(run).toHaveBeenCalledExactlyOnceWith(pause);
  });
});
