import { beforeEach, describe, expect, it, vi } from "vitest";
import { terminalsFor } from "../session/index.js";
import type { Terminal, Terminals } from "../terminal/index.js";
import { withPause, type Pause } from "./wait-hc-children.js";
import { pollPause } from "./wait-pause.js";

vi.mock("../session/index.js", () => ({
  terminalsFor: vi.fn(),
}));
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

function terminalsMock() {
  return {
    self: vi.fn((): string | undefined => "t1"),
    list: vi.fn(async (): Promise<Terminal[]> => []),
    run: vi.fn(),
    wait: vi.fn(),
  };
}
type TerminalsMock = ReturnType<typeof terminalsMock>;

function hcCaller(): TerminalsMock {
  const terminals = terminalsMock();
  vi.mocked(terminalsFor).mockReturnValue(terminals as unknown as Terminals);
  return terminals;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("withPause: the wait runs on the checks' poll interval, on hc as off it", () => {
  it("runs on the pause pollPause gives, and starts no watcher, when the caller is not an hc terminal", async () => {
    const terminals = hcCaller();
    terminals.self.mockReturnValue(undefined);
    const { clock } = clockAt();
    const pause = vi.fn(async () => false);
    vi.mocked(pollPause).mockReturnValue(pause);
    const run = vi.fn(async (_pause: Pause) => 0);
    const deps = { clock };

    expect(await withPause(deps, { prs: [5], ideas: 0 }, PLACE, run)).toBe(0);
    expect(pollPause).toHaveBeenCalledExactlyOnceWith(clock);
    expect(run).toHaveBeenCalledExactlyOnceWith(pause);
    expect(terminals.run).not.toHaveBeenCalled();
  });

  it("starts no gh watch child for a pull request wait from an hc terminal, and runs on the poll pause", async () => {
    const terminals = hcCaller();
    const { clock } = clockAt();
    const pause = vi.fn(async () => false);
    vi.mocked(pollPause).mockReturnValue(pause);
    const run = vi.fn(async (_pause: Pause) => 0);
    const deps = { clock };

    expect(await withPause(deps, { prs: [5], ideas: 0 }, PLACE, run)).toBe(0);
    expect(terminals.run).not.toHaveBeenCalled();
    expect(terminals.list).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledExactlyOnceWith(pause);
  });
});
