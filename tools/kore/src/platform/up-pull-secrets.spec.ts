import { beforeEach, expect, test, vi } from "vitest";
import { isLocalProvider } from "../config/index.js";
import { installLocalTrust } from "../security/index.js";
import { bootstrapControllers, orphanCheckDeferred } from "./bootstrap.js";
import { applyGoldenPathPullSecrets } from "./golden-path-pull-secrets.js";
import {
  awaitArgocdDelivery,
  awaitSigninApplications,
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { checkOrphansOrRemove } from "./rollout-removal.js";
import { platformUp } from "./up.js";
import { finishPlatformUp } from "./up-finish.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../security/index.js");
vi.mock("./bootstrap.js");
vi.mock("./golden-path-pull-secrets.js");
vi.mock("./handover.js");
vi.mock("./rollout-removal.js");
vi.mock("./up-finish.js");

const local = fakeRepository({ provider: "k3d" });
let order: string[];

beforeEach(() => {
  order = [];
  const step = (name: string) => async () => void order.push(name);
  vi.mocked(bootstrapControllers).mockImplementation(async (repo) => {
    order.push("bootstrap");
    return repo;
  });
  vi.mocked(installLocalTrust).mockImplementation(step("trust"));
  vi.mocked(reconcileConfigurations).mockImplementation(step("configure"));
  vi.mocked(checkOrphansOrRemove).mockImplementation(step("orphans"));
  vi.mocked(applyGoldenPathPullSecrets).mockImplementation(
    step("pull-secrets"),
  );
  vi.mocked(awaitArgocdDelivery).mockImplementation(step("delivery"));
  vi.mocked(reconcileStagedConfigurations).mockImplementation(step("staged"));
  vi.mocked(awaitSigninApplications).mockImplementation(step("signin"));
  vi.mocked(finishPlatformUp).mockImplementation(step("finish"));
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(orphanCheckDeferred).mockReturnValue(true);
});

test("the pull secrets step runs after the configuration and the orphan check, and before the delivery wait", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(order).toEqual([
    "bootstrap",
    "trust",
    "configure",
    "orphans",
    "pull-secrets",
    "delivery",
    "staged",
    "signin",
    "finish",
  ]);
});

test("a failing pull secrets step stops up before the delivery wait and the finish step", async () => {
  vi.mocked(applyGoldenPathPullSecrets).mockRejectedValueOnce(
    new Error("could not place the registry read secret"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "could not place the registry read secret",
  );
  expect(awaitArgocdDelivery).not.toHaveBeenCalled();
  expect(finishPlatformUp).not.toHaveBeenCalled();
});
