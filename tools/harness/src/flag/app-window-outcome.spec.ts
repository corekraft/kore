import { describe, expect, it, vi } from "vitest";
import type { AppWindowInput } from "./app-window-writer.js";
import type { WindowRecord } from "./app-windows.js";
import {
  recordWindowOutcome,
  type OutcomePorts,
} from "./app-window-outcome.js";

const FLAG = "leads.new-checkout";
const ENVIRONMENT = "vps";
const PATH = "infra/app-outcomes/vps/leads.new-checkout/window.json";
const DIGEST = `sha256:${"a".repeat(64)}`;
const OTHER_DIGEST = `sha256:${"c".repeat(64)}`;
const START = new Date("2026-12-09T10:00:00.000Z");
const END = new Date("2026-12-09T11:00:00.000Z");

const INPUT: AppWindowInput = {
  result: "confirmed",
  app: "leads",
  flag: FLAG,
  environment: ENVIRONMENT,
  digest: DIGEST,
  commit: "b".repeat(40),
  window: { start: START, end: END },
  evidence: "platform activation window over kube-state-metrics series",
  evidenceSet: ["availability", "restarts"],
  series: [{ name: "kube_deployment_status_replicas_available", value: "3" }],
  summary: "every check in the evidence set held",
};

const recorded = (overrides: Partial<WindowRecord> = {}): WindowRecord => ({
  path: PATH,
  flag: FLAG,
  environment: ENVIRONMENT,
  kind: "verification",
  result: "confirmed",
  digest: DIGEST,
  start: START.toISOString(),
  end: END.toISOString(),
  ...overrides,
});

function ports(listed: WindowRecord[] = []) {
  const list = vi.fn(() => Promise.resolve(listed));
  const recordWindow = vi.fn((_input: AppWindowInput) =>
    Promise.resolve("infra/app-outcomes/vps/leads.new-checkout/new.json"),
  );
  const fake: OutcomePorts = { windows: { list }, recordWindow };
  return { fake, list, recordWindow };
}

describe("recordWindowOutcome records a window once", () => {
  it("records the window when no record holds its start and end", async () => {
    const { fake, recordWindow } = ports();
    const path = await recordWindowOutcome(fake, INPUT);
    expect(recordWindow).toHaveBeenCalledWith(INPUT);
    expect(path).toBe("infra/app-outcomes/vps/leads.new-checkout/new.json");
  });

  it("lists the windows of the input's flag and environment, and no other", async () => {
    const { fake, list } = ports();
    await recordWindowOutcome(fake, INPUT);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(FLAG, ENVIRONMENT);
  });

  it("reuses an identical record on a rerun and writes nothing", async () => {
    const { fake, recordWindow } = ports([recorded()]);
    expect(await recordWindowOutcome(fake, INPUT)).toBe(PATH);
    expect(recordWindow).not.toHaveBeenCalled();
  });

  it("ignores a record for another window, whose start and end differ", async () => {
    const { fake, recordWindow } = ports([
      recorded({ start: "2026-12-08T10:00:00.000Z" }),
    ]);
    await recordWindowOutcome(fake, INPUT);
    expect(recordWindow).toHaveBeenCalledWith(INPUT);
  });

  it("refuses to record over a window already recorded with another result, and names it", async () => {
    const { fake, recordWindow } = ports([recorded({ result: "refuted" })]);
    await expect(recordWindowOutcome(fake, INPUT)).rejects.toThrow(
      `${PATH} already holds the app flag window for ${FLAG} in ${ENVIRONMENT} from ${START.toISOString()} to ${END.toISOString()} with result refuted at ${DIGEST}`,
    );
    expect(recordWindow).not.toHaveBeenCalled();
  });

  it("refuses to record over a window already recorded for another digest", async () => {
    const { fake, recordWindow } = ports([recorded({ digest: OTHER_DIGEST })]);
    await expect(recordWindowOutcome(fake, INPUT)).rejects.toThrow(
      `with result confirmed at ${OTHER_DIGEST}`,
    );
    expect(recordWindow).not.toHaveBeenCalled();
  });
});
