import { describe, expect, it } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { renderOverlay, type OverlayRender } from "./overlay-render.js";
import { NO_THROWAWAY_NOTE } from "./throwaway-admin.js";

const ROOT = "/repo";
const CLI = "/repo/tools/kore/dist/src/cli/cli.js";
const PR = 2198;
const BASE = "1111222233334444555566667777888899990000";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_DIR = "/repo/.kore/evidence/pr-2198-render-base-111122223333";
const HEAD_DIR = "/repo/.kore/evidence/pr-2198-render-head-0123456789ab";
const USAGE_WITH_FLAG =
  "kore platform render --offline [--throwaway-admin-password-stdin]\n";
const USAGE_WITHOUT_FLAG = "kore platform render --offline\n";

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

function usageOf(stdout: string): FakeResponse {
  return {
    match: (command, args) => command === "node" && args.includes("help"),
    result: { stdout },
  };
}

function sameDiff(): FakeResponse {
  return { match: (command) => command === "diff", result: { code: 0 } };
}

function rendersOf(runner: FakeRunner) {
  return runner.calls.filter((call) => call.args.includes("render"));
}

describe("renderOverlay gives both renders of one comparison the same throwaway password, on stdin", () => {
  it("passes the flag to the base and the head render, and the same password as each render's stdin, never on argv", async () => {
    const runner = new FakeRunner([usageOf(USAGE_WITH_FLAG), sameDiff()]);

    await renderOverlay(runner, input());

    const [base, head] = rendersOf(runner);
    expect(rendersOf(runner)).toHaveLength(2);
    for (const render of [base, head]) {
      expect(render?.args).toContain("--throwaway-admin-password-stdin");
    }
    const password = base?.options?.input;
    expect(password).toEqual(expect.any(String));
    expect(password).not.toBe("");
    expect(head?.options?.input).toBe(password);
    for (const render of [base, head]) {
      expect(render?.args.join("\n")).not.toContain(password ?? "");
    }
  });

  it("gives each comparison its own password, so a later comparison never reuses an earlier one", async () => {
    const first = new FakeRunner([usageOf(USAGE_WITH_FLAG), sameDiff()]);
    const second = new FakeRunner([usageOf(USAGE_WITH_FLAG), sameDiff()]);

    await renderOverlay(first, input());
    await renderOverlay(second, input());

    expect(rendersOf(first)[0]?.options?.input).not.toBe(
      rendersOf(second)[0]?.options?.input,
    );
  });

  it("gives the renders neither the flag nor a password when the built CLI has no such flag, and says so in the run", async () => {
    const runner = new FakeRunner([usageOf(USAGE_WITHOUT_FLAG), sameDiff()]);

    const run = await renderOverlay(runner, input());

    for (const render of rendersOf(runner)) {
      expect(render.args).not.toContain("--throwaway-admin-password-stdin");
      expect(render.options?.input).toBeUndefined();
    }
    expect(run.output).toContain(NO_THROWAWAY_NOTE);
    expect(run.code).toBe(0);
  });

  it("states no note when the password was given, so a run with the flag reads as before", async () => {
    const runner = new FakeRunner([usageOf(USAGE_WITH_FLAG), sameDiff()]);

    const run = await renderOverlay(runner, input());

    expect(run.output).not.toContain(NO_THROWAWAY_NOTE);
  });
});
