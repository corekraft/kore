import { expect, test, vi } from "vitest";
import { composePlatformDelivery, platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;

test("platform render given a chart lock composes it through the platform composition, then renders what that gives", async () => {
  const composed = fakeRepository({}, "/composed");
  flags({ offline: true, "platform-chart-lock": "c.json" });
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  const context = fakeContext({ command: "platform", action: "render" });
  expect(await platformCommand(context)).toBe(0);
  expect(composePlatformDelivery).toHaveBeenCalledWith(repository, runner, {
    chartLock: "c.json",
    templateLock: undefined,
  });
  expect(platformRender).toHaveBeenCalledWith(composed, runner, undefined, {
    offline: true,
  });
  expect(print).toHaveBeenCalledWith(
    { status: "valid", output: "stdout discarded" },
    false,
  );
});

test("platform render given a template lock alone composes that lock too, and no chart lock", async () => {
  flags({ offline: true, "platform-template-lock": "t.json" });
  const context = fakeContext({ command: "platform", action: "render" });
  await platformCommand(context);
  expect(composePlatformDelivery).toHaveBeenCalledWith(repository, runner, {
    chartLock: undefined,
    templateLock: "t.json",
  });
});

test("a refused lock stops platform render before anything is rendered or printed", async () => {
  flags({ offline: true, "platform-template-lock": "t.json" });
  vi.mocked(composePlatformDelivery).mockRejectedValueOnce(
    new Error(
      "--platform-template-lock t.json must be the template-images.lock.json of a release",
    ),
  );
  const context = fakeContext({ command: "platform", action: "render" });
  await expect(platformCommand(context)).rejects.toThrow(
    "--platform-template-lock t.json",
  );
  expect(platformRender).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("platform render given neither lock is unchanged: it renders the repository as it was and composes no lock", async () => {
  flags({ offline: true });
  const context = fakeContext({ command: "platform", action: "render" });
  expect(await platformCommand(context)).toBe(0);
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
  });
});

test("platform render given a chart lock renders the composed repository with its features as composed, setting no flag in memory", async () => {
  const features = {
    "render-skips-flag-off": false,
    "ingress-agentgateway": true,
  };
  const composed = fakeRepository({ features }, "/composed");
  flags({ offline: true, "platform-chart-lock": "c.json" });
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  const context = fakeContext({ command: "platform", action: "render" });
  await platformCommand(context);
  expect(platformRender).toHaveBeenCalledWith(composed, runner, undefined, {
    offline: true,
  });
  expect(
    vi.mocked(platformRender).mock.calls[0]?.[0].environment.features,
  ).toEqual(features);
});
