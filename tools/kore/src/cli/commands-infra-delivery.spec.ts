import { expect, test, vi } from "vitest";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
} from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { actionsOf, flags } from "./commands-infra-support.js";
import {
  fakeContext,
  fakeRepository,
  parsedArgs,
  sharedRunner,
} from "./cli-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

test("platform up hands the gate a run that composes the chart lock, then the template lock, then the Kore URL, and applies the composed repository, so every delivery is checked before the cluster is touched", async () => {
  const withURL = fakeRepository();
  flags({
    "platform-chart-lock": "l.json",
    "platform-template-lock": "t.json",
  });
  vi.mocked(composePlatformDelivery).mockResolvedValue(withURL);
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
  expect(composePlatformDelivery).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { chartLock: "l.json", templateLock: "t.json" },
  );
  expect(platformUp).toHaveBeenCalledWith(withURL, sharedRunner, {
    onHost: false,
  });
});

test("platform up without --recover hands the rollout gate recover as false, so a plain up is never refused as a recover", async () => {
  const context = fakeContext({
    command: "platform",
    action: "up",
    parsed: parsedArgs({}),
  });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(platformUpGated).toHaveBeenCalledWith(
    expect.objectContaining({ recover: false }),
  );
});

test.each([
  ["as a bare flag", true],
  ["with a value of true", "true"],
])(
  "platform up hands --recover to the rollout gate when it is given %s",
  async (_form, value) => {
    const context = fakeContext({
      command: "platform",
      action: "up",
      parsed: parsedArgs({ recover: value }),
    });
    await platformCommand(context);
    await actionsOf().up!(context, sharedRunner);
    expect(platformUpGated).toHaveBeenCalledWith(
      expect.objectContaining({ recover: true }),
    );
  },
);
