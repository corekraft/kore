import { expect, test, vi } from "vitest";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
  refuseRecover,
  refuseWhileHoldLive,
} from "../platform/index.js";
import { boolFlag, stringFlag } from "./flags.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { platformUpAction } from "./platform-up-action.js";

vi.mock("../platform/index.js");
vi.mock("./flags.js");

function flags(values: Record<string, string | boolean>): void {
  vi.mocked(stringFlag).mockImplementation((_parsed, name) =>
    typeof values[name] === "string" ? values[name] : undefined,
  );
  vi.mocked(boolFlag).mockImplementation(
    (_parsed, name) => values[name] === true,
  );
}

test("platform up composes the chart lock, then the template lock, and applies the composed repository through the rollout gate, so every delivery is checked before the cluster is touched", async () => {
  const composed = fakeRepository();
  flags({
    "platform-chart-lock": "l.json",
    "platform-template-lock": "t.json",
  });
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up();
  });
  const context = fakeContext({ command: "platform", action: "up" });
  await platformUpAction(context, sharedRunner);
  expect(platformUpGated).toHaveBeenCalledWith(
    expect.objectContaining({
      repository: context.repository,
      runner: sharedRunner,
      locks: { chartLock: "l.json", templateLock: "t.json" },
    }),
  );
  expect(composePlatformDelivery).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { chartLock: "l.json", templateLock: "t.json" },
  );
  expect(platformUp).toHaveBeenCalledWith(composed, sharedRunner);
});

test("platform up --recover is refused before the gate, so nothing is composed or applied", async () => {
  flags({ recover: true });
  vi.mocked(refuseRecover).mockImplementation(() => {
    throw new Error("--recover is refused in vps");
  });
  const context = fakeContext({ command: "platform", action: "up" });
  await expect(platformUpAction(context, sharedRunner)).rejects.toThrow(
    "--recover is refused in vps",
  );
  expect(refuseRecover).toHaveBeenCalledWith(context.repository);
  expect(platformUpGated).not.toHaveBeenCalled();
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(platformUp).not.toHaveBeenCalled();
});

test("platform up without --recover reads the live hold inside the gate, before the delivery is composed, so a live hold stops the up before anything is applied", async () => {
  flags({});
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up();
  });
  const context = fakeContext({ command: "platform", action: "up" });
  await platformUpAction(context, sharedRunner);
  expect(refuseWhileHoldLive).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
  );
  expect(
    vi.mocked(refuseWhileHoldLive).mock.invocationCallOrder[0]! <
      vi.mocked(composePlatformDelivery).mock.invocationCallOrder[0]!,
  ).toBe(true);
  expect(refuseRecover).not.toHaveBeenCalled();
});
