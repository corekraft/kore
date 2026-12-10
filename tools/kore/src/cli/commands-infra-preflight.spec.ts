import { expect, test, vi } from "vitest";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
} from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { actionsOf, flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();

test("platform up hands the gate both locks it was given, and composes and applies only inside the callback the gate runs", async () => {
  flags({
    "platform-chart-lock": "c.json",
    "platform-template-lock": "t.json",
  });
  vi.mocked(composePlatformDelivery).mockResolvedValue(repository);
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up();
  });
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(platformUpGated).toHaveBeenCalledWith(
    expect.objectContaining({
      repository: context.repository,
      runner: sharedRunner,
      locks: { chartLock: "c.json", templateLock: "t.json" },
    }),
  );
  const [gate] = vi.mocked(platformUpGated).mock.invocationCallOrder;
  expect(gate).toBeLessThan(
    vi.mocked(composePlatformDelivery).mock.invocationCallOrder[0] ?? Infinity,
  );
  expect(gate).toBeLessThan(
    vi.mocked(platformUp).mock.invocationCallOrder[0] ?? Infinity,
  );
});

test("platform up with --on-host gives the gate the on-host option as true", async () => {
  flags({ "on-host": true });
  vi.mocked(platformUpGated).mockImplementation(async () => {});
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(platformUpGated).toHaveBeenCalledWith(
    expect.objectContaining({ onHost: true }),
  );
});

test("platform up without --on-host does not give the gate the on-host option as true", async () => {
  flags({});
  vi.mocked(platformUpGated).mockImplementation(async () => {});
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(platformUpGated).toHaveBeenCalledWith(
    expect.objectContaining({ onHost: false }),
  );
});

test("a refusal from the gate stops platform up before any lock is composed, so the refusal reaches the operator and nothing is applied", async () => {
  vi.mocked(platformUpGated).mockRejectedValueOnce(
    new Error("kore platform up --environment vps stopped before any change"),
  );
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await expect(actionsOf().up!(context, sharedRunner)).rejects.toThrow(
    "stopped before any change",
  );
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(platformUp).not.toHaveBeenCalled();
});
