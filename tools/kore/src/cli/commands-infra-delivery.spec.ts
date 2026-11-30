import { expect, test, vi } from "vitest";
import { composePlatformDelivery, platformUp } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { actionsOf, flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

test("platform up installs from the repository composed with the chart lock and the template lock, so every delivery is checked before the cluster is touched", async () => {
  const withURL = fakeRepository();
  flags({
    "platform-chart-lock": "l.json",
    "platform-template-lock": "t.json",
  });
  vi.mocked(composePlatformDelivery).mockResolvedValue(withURL);
  const context = fakeContext({ command: "platform", action: "up" });
  await platformCommand(context);
  await actionsOf().up!(context, sharedRunner);
  expect(composePlatformDelivery).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { chartLock: "l.json", templateLock: "t.json" },
  );
  expect(platformUp).toHaveBeenCalledWith(withURL, sharedRunner);
});
