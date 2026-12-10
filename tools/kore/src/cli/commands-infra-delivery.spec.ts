import { expect, test, vi } from "vitest";
import { platformUpGated, platformUpWithRecovery } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { actionsOf, flags } from "./commands-infra-support.js";
import { fakeContext, sharedRunner } from "./cli-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

test("platform up hands the gate a run that brings the platform up from the chart lock and the template lock, so every delivery is checked before the cluster is touched", async () => {
  flags({
    "platform-chart-lock": "l.json",
    "platform-template-lock": "t.json",
  });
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
      locks: { chartLock: "l.json", templateLock: "t.json" },
    }),
  );
  expect(platformUpWithRecovery).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { chartLock: "l.json", templateLock: "t.json" },
    false,
    expect.any(Function),
  );
});

test("platform up passes --recover to the recovery path, so the hold is requested only when the flag is given", async () => {
  flags({ recover: true });
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up();
  });
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(platformUpWithRecovery).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { chartLock: undefined, templateLock: undefined },
    true,
    expect.any(Function),
  );
});
