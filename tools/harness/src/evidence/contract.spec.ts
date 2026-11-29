import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cliBuilt, JudgeError, KORE_CLI } from "../judge/index.js";
import { FakeRunner } from "../testing/index.js";
import { addCheckout, checkoutDir, removeCheckout } from "./checkout.js";
import { contractReady, contractRuns, type ContractInput } from "./contract.js";
import { renderOverlay } from "./overlay-render.js";
import { touchedOverlays } from "./overlays.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  cliBuilt: vi.fn(),
}));
vi.mock("./checkout.js", () => ({
  addCheckout: vi.fn(),
  checkoutDir: vi.fn(),
  removeCheckout: vi.fn(),
}));
vi.mock("./overlay-render.js", () => ({
  renderOverlay: vi.fn(),
}));
vi.mock("./overlays.js", () => ({
  touchedOverlays: vi.fn(),
}));

const ROOT = "/repo";
const PR = 2198;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const BASE_DIR = "/repo/.kore/evidence/pr-2198-render-base-111122223333";
const HEAD_DIR = "/repo/.kore/evidence/pr-2198-render-head-0123456789ab";
const ENV = { PATH: "/usr/bin" };
const SITE = { pr: PR, root: ROOT };

function input(): ContractInput {
  return {
    pr: PR,
    root: ROOT,
    head: HEAD,
    mergeBase: MERGE_BASE,
    environmentVariables: ENV,
  };
}

const RENDERED = {
  command: "render",
  code: 0,
  output: "same",
};

/** The checkout directory each render checkout is made at, by its name prefix. */
function dirOf(_site: unknown, name: string): string {
  if (name === "render-base-") {
    return BASE_DIR;
  }
  return HEAD_DIR;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cliBuilt).mockResolvedValue(true);
  vi.mocked(checkoutDir).mockImplementation(dirOf);
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(removeCheckout).mockResolvedValue(undefined);
  vi.mocked(touchedOverlays).mockResolvedValue(["local", "vps"]);
  vi.mocked(renderOverlay).mockResolvedValue(RENDERED);
});

describe("contractReady refuses a contract whose renders cannot run", () => {
  it("passes when the kore CLI is built in the checkout the evidence runs from", async () => {
    await expect(contractReady(ROOT)).resolves.toBeUndefined();
    expect(vi.mocked(cliBuilt)).toHaveBeenCalledWith(ROOT);
  });

  it("refuses, naming the build, when the kore CLI is not built", async () => {
    vi.mocked(cliBuilt).mockResolvedValue(false);

    const failure = contractReady(ROOT);

    await expect(failure).rejects.toThrow(JudgeError);
    await expect(failure).rejects.toThrow(KORE_CLI);
    await expect(failure).rejects.toThrow("npm --prefix tools/kore run build");
  });
});

describe("contractRuns renders each overlay a change touches, at the merge base and the head", () => {
  it("states the change touches no overlay, and renders nothing, when none is touched", async () => {
    vi.mocked(touchedOverlays).mockResolvedValue([]);
    const runner = new FakeRunner();

    const runs = await contractRuns(runner, input());

    expect(runs).toHaveLength(1);
    expect(runs[0]?.code).toBe(0);
    expect(runs[0]?.command).toContain("no environment overlay");
    expect(vi.mocked(renderOverlay)).not.toHaveBeenCalled();
    expect(vi.mocked(addCheckout)).not.toHaveBeenCalled();
  });

  it("reads the touched overlays between the merge base and the head, from this checkout", async () => {
    const runner = new FakeRunner();

    await contractRuns(runner, input());

    expect(vi.mocked(touchedOverlays)).toHaveBeenCalledWith(runner, {
      root: ROOT,
      mergeBase: MERGE_BASE,
      head: HEAD,
    });
  });
});

describe("contractRuns checks out each side, renders, and cleans up", () => {
  it("checks out the merge base and the head, renders each touched environment in each, and returns the runs in order", async () => {
    const runner = new FakeRunner();

    const runs = await contractRuns(runner, input());

    expect(runs).toEqual([RENDERED, RENDERED]);
    expect(vi.mocked(addCheckout).mock.calls).toEqual([
      [runner, SITE, BASE_DIR, MERGE_BASE, "merge base"],
      [runner, SITE, HEAD_DIR, HEAD, "head"],
    ]);
    expect(vi.mocked(renderOverlay).mock.calls.map((call) => call[1])).toEqual([
      {
        pr: PR,
        root: ROOT,
        environment: "local",
        cli: join(ROOT, KORE_CLI),
        environmentVariables: ENV,
        base: { commit: MERGE_BASE, dir: BASE_DIR },
        head: { commit: HEAD, dir: HEAD_DIR },
      },
      {
        pr: PR,
        root: ROOT,
        environment: "vps",
        cli: join(ROOT, KORE_CLI),
        environmentVariables: ENV,
        base: { commit: MERGE_BASE, dir: BASE_DIR },
        head: { commit: HEAD, dir: HEAD_DIR },
      },
    ]);
  });

  it("removes both checkouts after the renders, the head first", async () => {
    const runner = new FakeRunner();

    await contractRuns(runner, input());

    expect(vi.mocked(removeCheckout).mock.calls).toEqual([
      [runner, SITE, HEAD_DIR],
      [runner, SITE, BASE_DIR],
    ]);
  });

  it("removes both checkouts even when a render throws, and rethrows", async () => {
    const runner = new FakeRunner();
    vi.mocked(renderOverlay).mockRejectedValue(new Error("boom"));

    await expect(contractRuns(runner, input())).rejects.toThrow("boom");

    expect(vi.mocked(removeCheckout).mock.calls).toEqual([
      [runner, SITE, HEAD_DIR],
      [runner, SITE, BASE_DIR],
    ]);
  });

  it("removes the merge base checkout and renders nothing when the head checkout cannot be made", async () => {
    const runner = new FakeRunner();
    vi.mocked(addCheckout)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new JudgeError("no head"));

    await expect(contractRuns(runner, input())).rejects.toThrow("no head");

    expect(vi.mocked(renderOverlay)).not.toHaveBeenCalled();
    expect(vi.mocked(removeCheckout).mock.calls).toEqual([
      [runner, SITE, BASE_DIR],
    ]);
  });
});
