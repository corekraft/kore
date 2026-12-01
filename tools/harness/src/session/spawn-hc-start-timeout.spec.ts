// The start timeout (#2874): a run that never settles is bounded by START_TIMEOUT_MS on an unref'd timer of the injected
// clock. The start then settles with a live terminal its session labels, or closes its record as blocked. The spec
// fires the timer by hand, since the fake sleep resolves at once.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeRegistry,
  hungClockDeps,
  type FakeDeps,
} from "./deps-support.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import {
  START_TIMEOUT_MS,
  STUCK_START_AGE_MS,
  startSession,
} from "./spawn-hc-start.js";
import { recordLaunch } from "./spawn-record.js";

vi.mock("./backend.js", () => ({
  hcMessage: vi.fn(
    (error: { error: { message: string } }) => `hc: ${error.error.message}`,
  ),
}));
vi.mock("./spawn-hc-brief.js");
vi.mock("./spawn-record.js");

const CREATED_AT = "2026-01-02T03:04:05.000Z";
const NAME = "image-trust-reader";
const OPERAND = "Read the rules.";
const LABEL = { "kore-session": NAME };

let deps: FakeDeps;
let terminals: FakeTerminals;
let registry: ReturnType<typeof fakeRegistry>;
let admitted: Admitted;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = hungClockDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  registry = fakeRegistry();
  registry.create.mockResolvedValue(undefined);
  registry.write.mockResolvedValue(undefined);
  vi.mocked(briefOperand).mockResolvedValue(OPERAND);
  admitted = {
    requested: {
      values: {
        role: "reader",
        name: NAME,
        brief: OPERAND,
        model: "claude-sonnet-5-5",
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
    },
    parent: { parent: "t1", delivery: false },
    terminals,
    reserved: { registry: asRegistry(registry), cwd: "/repo", main: "/main" },
  };
});

/** A timer the spec fires by hand: its promise resolves only when fire is called. */
function manualTimer(): { promise: Promise<void>; fire: () => void } {
  let fire: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return { promise, fire };
}

/** Starts a session whose hc run never settles, then fires the start timeout. */
function startAndTimeOut(): ReturnType<typeof startSession> {
  vi.spyOn(terminals, "run").mockReturnValue(
    new Promise<never>(() => undefined),
  );
  const timer = manualTimer();
  deps.clock.sleep.mockReturnValue(timer.promise);
  const started = startSession(deps, admitted);
  timer.fire();
  return started;
}

const NO_LIVE_ERROR = `hc did not start ${NAME} within 5 minutes: no live terminal is labelled kore-session=${NAME}. Its record is closed as blocked. A late hc run may have left a terminal behind: check hc ls --label kore-session=${NAME}, kill or remove any leftover terminal (hc kill <t>, hc rm <t>), then rerun session spawn ${NAME}.`;

describe("startSession bounds a run that never settles with the start timeout", () => {
  it("waits on the clock for the start timeout, as an unref'd timer", async () => {
    await startAndTimeOut();

    expect(deps.clock.sleep).toHaveBeenCalledExactlyOnceWith(START_TIMEOUT_MS, {
      unref: true,
    });
  });

  it("closes its record as blocked, naming the timeout, when no live terminal carries its label", async () => {
    await expect(startAndTimeOut()).resolves.toEqual({ error: NO_LIVE_ERROR });

    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      version: 1,
      backend: "hc",
      name: NAME,
      paneId: "",
      model: "claude-sonnet-5-5",
      role: "reader",
      effort: "high",
      createdAt: CREATED_AT,
      starting: true,
      closedAt: CREATED_AT,
      result: {
        outcome: "blocked",
        at: CREATED_AT,
        summary: `hc did not settle the session within 5 minutes; no live terminal is labelled kore-session=${NAME}`,
      },
    });
    expect(recordLaunch).not.toHaveBeenCalled();
  });

  it("does not settle with a finished terminal under its label", async () => {
    const { id } = (await terminals.run({
      argv: ["bash"],
      cwd: "/w",
      labels: LABEL,
    })) as { id: string };
    terminals.finish(id, 0);

    await expect(startAndTimeOut()).resolves.toEqual({ error: NO_LIVE_ERROR });
    expect(recordLaunch).not.toHaveBeenCalled();
  });
});

describe("startSession settles a timed-out start with a live terminal its session labels", () => {
  it("settles with that terminal as an ordinary start, and records its launch", async () => {
    const { id } = (await terminals.run({
      argv: ["bash"],
      cwd: "/w",
      labels: LABEL,
    })) as { id: string };
    const list = vi.spyOn(terminals, "list");

    await expect(startAndTimeOut()).resolves.toEqual({ terminal: id });

    expect(list).toHaveBeenCalledWith({ labels: LABEL });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      version: 1,
      backend: "hc",
      name: NAME,
      paneId: id,
      terminal: id,
      model: "claude-sonnet-5-5",
      role: "reader",
      effort: "high",
      createdAt: CREATED_AT,
    });
    expect(recordLaunch).toHaveBeenCalledWith(
      deps,
      expect.objectContaining({ terminal: id }),
      { tierSource: "definition" },
      undefined,
    );
  });
});

describe("startSession closes a timed-out start as blocked when its terminals cannot be listed", () => {
  it("closes its record as blocked, naming the listing error", async () => {
    vi.spyOn(terminals, "list").mockResolvedValue({
      error: { kind: "unavailable", message: "hc is unreachable" },
    });

    await expect(startAndTimeOut()).resolves.toEqual({
      error: `hc did not start ${NAME} within 5 minutes: listing its terminals failed: hc: hc is unreachable. Its record is closed as blocked. Once hc answers, check hc ls --label kore-session=${NAME}, kill or remove any leftover terminal a late hc run left (hc kill <t>, hc rm <t>), then rerun session spawn ${NAME}.`,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        closedAt: CREATED_AT,
        result: {
          outcome: "blocked",
          at: CREATED_AT,
          summary:
            "hc did not settle the session within 5 minutes; listing its terminals failed: hc: hc is unreachable",
        },
      }),
    );
  });
});

describe("the start timeout stays below the stuck-start age", () => {
  it("keeps the start timeout below the age at which a stuck start frees its name", () => {
    expect(START_TIMEOUT_MS).toBeLessThan(STUCK_START_AGE_MS);
  });
});
