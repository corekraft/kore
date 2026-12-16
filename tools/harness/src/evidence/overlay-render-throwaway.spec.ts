import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import type { Runner } from "../runtime/index.js";
import { renderOverlay, type OverlayRender } from "./overlay-render.js";
import {
  NO_THROWAWAY_NOTE,
  THROWAWAY_FLAG,
  throwawayPasswordFor,
  withStdinPipe,
} from "./throwaway-admin.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./throwaway-admin.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  throwawayPasswordFor: vi.fn(),
  withStdinPipe: vi.fn((runner: Runner) => runner),
}));

const ROOT = "/repo";
const CLI = "/repo/tools/kore/dist/src/cli/cli.js";
const PR = 2198;
const BASE = "1111222233334444555566667777888899990000";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_DIR = "/repo/.kore/evidence/pr-2198-render-base-111122223333";
const HEAD_DIR = "/repo/.kore/evidence/pr-2198-render-head-0123456789ab";

function input(): OverlayRender {
  return {
    pr: PR,
    root: ROOT,
    environment: "local",
    cli: CLI,
    environmentVariables: { PATH: "/usr/bin", KORE_ROOT: "/elsewhere" },
    base: { commit: BASE, dir: BASE_DIR },
    head: { commit: HEAD, dir: HEAD_DIR },
  };
}

function sameDiff(): FakeResponse {
  return { match: (command) => command === "diff", result: { code: 0 } };
}

function rendersOf(runner: FakeRunner) {
  return runner.calls.filter((call) => call.args.includes("render"));
}

describe("renderOverlay gives both renders of one comparison the same throwaway password, on stdin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes the flag to the base and the head render, and the same password as each render's stdin, never on argv", async () => {
    vi.mocked(throwawayPasswordFor).mockResolvedValueOnce(
      "value-for-one-comparison",
    );
    const runner = new FakeRunner();
    const piped = new FakeRunner([sameDiff()]);
    vi.mocked(withStdinPipe).mockReturnValueOnce(piped);

    await renderOverlay(runner, input());

    expect(withStdinPipe).toHaveBeenCalledWith(
      runner,
      "value-for-one-comparison",
    );
    expect(rendersOf(runner)).toHaveLength(0);
    const [base, head] = rendersOf(piped);
    expect(rendersOf(piped)).toHaveLength(2);
    for (const render of [base, head]) {
      expect(render?.args).toContain(THROWAWAY_FLAG);
      expect(render?.args.join("\n")).not.toContain("value-for-one-comparison");
      expect(render?.options?.input).toBe("value-for-one-comparison");
    }
  });

  it("asks for a password once per comparison, from the runner and the CLI it renders with", async () => {
    vi.mocked(throwawayPasswordFor).mockResolvedValue("value");
    const first = new FakeRunner([sameDiff()]);
    const second = new FakeRunner([sameDiff()]);

    await renderOverlay(first, input());
    await renderOverlay(second, input());

    expect(throwawayPasswordFor).toHaveBeenCalledTimes(2);
    expect(throwawayPasswordFor).toHaveBeenNthCalledWith(1, first, CLI);
    expect(throwawayPasswordFor).toHaveBeenNthCalledWith(2, second, CLI);
  });

  it("gives the renders neither the flag nor a password when the built CLI has no such flag, and says so in the run", async () => {
    vi.mocked(throwawayPasswordFor).mockResolvedValueOnce(undefined);
    const runner = new FakeRunner([sameDiff()]);

    const run = await renderOverlay(runner, input());

    expect(withStdinPipe).toHaveBeenCalledWith(runner, undefined);
    for (const render of rendersOf(runner)) {
      expect(render.args).not.toContain(THROWAWAY_FLAG);
      expect(render.options?.input).toBeUndefined();
    }
    expect(run.output).toContain(NO_THROWAWAY_NOTE);
    expect(run.code).toBe(0);
  });

  it("states no note when the password was given, so a run with the flag reads as before", async () => {
    vi.mocked(throwawayPasswordFor).mockResolvedValueOnce("value");
    const runner = new FakeRunner([sameDiff()]);

    const run = await renderOverlay(runner, input());

    expect(run.output).not.toContain(NO_THROWAWAY_NOTE);
  });
});
