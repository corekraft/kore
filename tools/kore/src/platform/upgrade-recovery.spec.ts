import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { patchFailure } from "./helm-patch.js";
import { recoverRelease } from "./release-recovery.js";
import {
  recoverUndeployedRelease,
  upgradeRecovering,
} from "./upgrade-recovery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./helm-patch.js");
vi.mock("./release-recovery.js");

const repository = fakeRepository();
const chart = fakeComponent();
const commandFailure = () =>
  new CommandError("helm", [], { stdout: "", stderr: "boom", code: 1 });

beforeEach(() => {
  vi.mocked(patchFailure).mockResolvedValue(undefined);
  vi.mocked(recoverRelease).mockResolvedValue("none");
});

test.each([
  ["uninstalled", true],
  ["rolled-back", true],
  ["none", false],
] as const)(
  "a recovery that returned %s reports whether it changed the release (%s)",
  async (recovery, changed) => {
    vi.mocked(recoverRelease).mockResolvedValue(recovery);
    await expect(
      recoverUndeployedRelease(repository, fakeRunner().runner, chart),
    ).resolves.toBe(changed);
  },
);

test.each([true, false])(
  "a release is recovered knowing whether kore-config-delivery is installed (%s), so the Argo CD refusal applies only once it is",
  async (deliveryInstalled) => {
    const { runner } = fakeRunner();
    await recoverUndeployedRelease(
      repository,
      runner,
      chart,
      deliveryInstalled,
    );
    expect(recoverRelease).toHaveBeenCalledWith(
      repository,
      runner,
      chart,
      undefined,
      deliveryInstalled,
    );
  },
);

test("an upgrade that succeeds runs once and recovers nothing", async () => {
  const upgrade = vi.fn().mockResolvedValue(undefined);
  await upgradeRecovering(
    repository,
    fakeRunner().runner,
    chart,
    upgrade,
    false,
  );
  expect(upgrade).toHaveBeenCalledTimes(1);
  expect(recoverRelease).not.toHaveBeenCalled();
});

test("a failure that is not a command error is rethrown without any recovery", async () => {
  const upgrade = vi.fn().mockRejectedValue(new Error("disk full"));
  await expect(
    upgradeRecovering(repository, fakeRunner().runner, chart, upgrade, false),
  ).rejects.toThrow("disk full");
  expect(upgrade).toHaveBeenCalledTimes(1);
  expect(recoverRelease).not.toHaveBeenCalled();
});

test("a command error that a recovery cleared is retried once, and the retry's outcome stands", async () => {
  const upgrade = vi
    .fn()
    .mockRejectedValueOnce(commandFailure())
    .mockResolvedValueOnce(undefined);
  vi.mocked(recoverRelease).mockResolvedValue("uninstalled");
  await expect(
    upgradeRecovering(repository, fakeRunner().runner, chart, upgrade, false),
  ).resolves.toBeUndefined();
  expect(upgrade).toHaveBeenCalledTimes(2);
});

test("a command error the recovery left in place is rethrown with the patch problem Helm hides", async () => {
  const upgrade = vi.fn().mockRejectedValue(commandFailure());
  vi.mocked(patchFailure).mockResolvedValue("plugin patch rejected");
  await expect(
    upgradeRecovering(repository, fakeRunner().runner, chart, upgrade, false),
  ).rejects.toThrow(
    'plugin patch rejected; helm hid it as "plugin exited with error"',
  );
  expect(upgrade).toHaveBeenCalledTimes(1);
});

test("a command error no patch caused is rethrown as it was, and not retried", async () => {
  const upgrade = vi.fn().mockRejectedValue(commandFailure());
  await expect(
    upgradeRecovering(repository, fakeRunner().runner, chart, upgrade, false),
  ).rejects.toBeInstanceOf(CommandError);
  expect(upgrade).toHaveBeenCalledTimes(1);
});

test("the delivery state reaches the recovery of a failed upgrade", async () => {
  const { runner } = fakeRunner();
  const upgrade = vi.fn().mockRejectedValue(commandFailure());
  await expect(
    upgradeRecovering(repository, runner, chart, upgrade, true),
  ).rejects.toBeInstanceOf(CommandError);
  expect(recoverRelease).toHaveBeenCalledWith(
    repository,
    runner,
    chart,
    undefined,
    true,
  );
});
