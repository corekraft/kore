import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
} from "../platform/index.js";
import {
  fakeContext,
  fakeRepository,
  fakeRunner,
  parsedArgs,
} from "./cli-support.js";
import { platformUpAction } from "./platform-up-action.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
  platformRolloutRemoveFlag: "platform-rollout-remove",
}));
vi.mock("../platform/index.js");

const repository = fakeRepository();
const runner = fakeRunner();

function rolloutRemoveFlag(on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === "platform-rollout-remove",
  );
}

function upContext(flags: Record<string, boolean>) {
  return fakeContext({
    command: "platform",
    action: "up",
    repository,
    parsed: parsedArgs(flags),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(composePlatformDelivery).mockResolvedValue(repository);
  vi.mocked(platformUpGated).mockImplementation(async ({ onHost, up }) => {
    await up({ onHost: onHost === true });
  });
});

test("platform up with --on-host and the rollout-remove flag on hands platformUp the on-host option", async () => {
  rolloutRemoveFlag(true);
  await platformUpAction(upContext({ "on-host": true }), runner);
  expect(platformUp).toHaveBeenCalledWith(repository, runner, {
    onHost: true,
  });
});

test("platform up with --on-host and the rollout-remove flag off hands platformUp no on-host option", async () => {
  rolloutRemoveFlag(false);
  await platformUpAction(upContext({ "on-host": true }), runner);
  expect(platformUp).toHaveBeenCalledWith(repository, runner, {
    onHost: false,
  });
});

test("platform up without --on-host hands platformUp no on-host option, even with the rollout-remove flag on", async () => {
  rolloutRemoveFlag(true);
  await platformUpAction(upContext({}), runner);
  expect(platformUp).toHaveBeenCalledWith(repository, runner, {
    onHost: false,
  });
});

test("platform up reads the rollout-remove flag of the repository's environment, by its quoted name", async () => {
  rolloutRemoveFlag(true);
  await platformUpAction(upContext({ "on-host": true }), runner);
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "platform-rollout-remove",
  );
});
