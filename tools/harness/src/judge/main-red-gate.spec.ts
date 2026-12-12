import { beforeEach, describe, expect, it, vi } from "vitest";
import { modeOf, readInventory } from "../guardrail/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { mainRedGate } from "./main-red-gate.js";
import { fullRunPassed, readMainRed } from "./main-red-read.js";
import { refusalOf, repairsOf, type RedRun } from "./main-red.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("../guardrail/index.js", () => ({
  readInventory: vi.fn(),
  modeOf: vi.fn(),
}));
vi.mock("./main-red-read.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./main-red-read.js")>()),
  readMainRed: vi.fn(),
  fullRunPassed: vi.fn(),
}));
vi.mock("./main-red.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./main-red.js")>()),
  refusalOf: vi.fn(),
  repairsOf: vi.fn(),
}));

const REPO = "corekraft/kore";
const ROOT = "/repo";
const HEAD = "headsha123";
const RERUN = "harness judge merge 42";
const REFUSAL = "main is red. PR #42 was not merged.";

const failedRun: RedRun = {
  run: {
    id: 8,
    status: "completed",
    conclusion: "failure",
    headSha: "abcdef1234567890",
    url: "https://github.com/corekraft/kore/actions/runs/8",
    attempt: 1,
  },
  reason: "failed",
};

function input(body: string) {
  const runner: Runner = {
    run: vi.fn().mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body }),
      stderr: "",
    }),
  };
  return {
    fs: {} as FileSystem,
    runner,
    root: ROOT,
    repo: REPO,
    pr: 42,
    head: HEAD,
    rerun: RERUN,
  };
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(readInventory).mockResolvedValue({ guardrails: [] } as never);
  vi.mocked(modeOf).mockReturnValue("enforce");
  vi.mocked(readMainRed).mockResolvedValue({ ok: true, red: [failedRun] });
  vi.mocked(fullRunPassed).mockResolvedValue(true);
  vi.mocked(refusalOf).mockReturnValue(REFUSAL);
  vi.mocked(repairsOf).mockImplementation((body) =>
    body === "Repairs: 8" ? [8] : [],
  );
});

describe("mainRedGate", () => {
  it("reads nothing while the main-red-gate flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await mainRedGate(input(""))).toBeUndefined();
    expect(readMainRed).not.toHaveBeenCalled();
  });

  it("refuses a red main in enforce mode with the refusal of its red run", async () => {
    expect(await mainRedGate(input(""))).toEqual({
      mode: "enforce",
      refusal: REFUSAL,
    });
    expect(refusalOf).toHaveBeenCalledWith([failedRun], 42, REPO, RERUN);
  });

  it("lets a repair through while main is red when its full run passed on its head", async () => {
    expect(await mainRedGate(input("Repairs: 8"))).toEqual({
      mode: "enforce",
      refusal: undefined,
    });
    expect(refusalOf).not.toHaveBeenCalled();
  });

  it("refuses a repair whose head has no passed full run", async () => {
    vi.mocked(fullRunPassed).mockResolvedValue(false);
    expect(await mainRedGate(input("Repairs: 8"))).toEqual({
      mode: "enforce",
      refusal: REFUSAL,
    });
    expect(fullRunPassed).toHaveBeenCalledWith(
      expect.anything(),
      ROOT,
      REPO,
      HEAD,
    );
  });

  it("refuses a merge when the red state cannot be read, and names the read error", async () => {
    vi.mocked(readMainRed).mockResolvedValue({ ok: false, error: "HTTP 503" });
    expect(await mainRedGate(input(""))).toEqual({
      mode: "enforce",
      refusal:
        "main's red state cannot be read: HTTP 503. PR #42 was not merged. Fix the read, then rerun `harness judge merge 42`.",
    });
  });

  it("returns the refusal in audit mode, for the caller to record", async () => {
    vi.mocked(modeOf).mockReturnValue("audit");
    expect(await mainRedGate(input(""))).toEqual({
      mode: "audit",
      refusal: REFUSAL,
    });
  });

  it("records a pull request body that is not JSON as an unreadable read in audit mode, and throws nothing", async () => {
    vi.mocked(modeOf).mockReturnValue("audit");
    const runner: Runner = {
      run: vi.fn().mockResolvedValue({ code: 0, stdout: "<html>", stderr: "" }),
    };
    expect(await mainRedGate({ ...input(""), runner })).toEqual({
      mode: "audit",
      refusal: `main's red state cannot be read: gh could not read the body of PR #42: it printed no JSON. PR #42 was not merged. Fix the read, then rerun \`${RERUN}\`.`,
    });
  });
});
