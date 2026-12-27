import { beforeEach, expect, test, vi } from "vitest";
import { composeConfigDeliveryCommand } from "./commands-compose-config-delivery.js";
import { platformChartsAction } from "./commands-platform-charts.js";
import { fakeContext } from "./cli-support.js";

vi.mock("./commands-compose-config-delivery.js");
vi.mock("../platform/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

beforeEach(() => {
  vi.clearAllMocks();
});

test("hands compose-config-delivery to its handler and returns the exit code the handler gives", async () => {
  vi.mocked(composeConfigDeliveryCommand).mockResolvedValue(0);
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
  });
  expect(await platformChartsAction(context)).toBe(0);
  expect(composeConfigDeliveryCommand).toHaveBeenCalledWith(context);
});

test("answers undefined for an action it does not own, and runs no handler", async () => {
  const context = fakeContext({ command: "platform", action: "up" });
  expect(await platformChartsAction(context)).toBeUndefined();
  expect(composeConfigDeliveryCommand).not.toHaveBeenCalled();
});
