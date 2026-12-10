import { beforeEach, expect, test, vi } from "vitest";
import type { ChartDeliveryValues, Repository } from "../config/index.js";
import { featureEnabled } from "../config/index.js";
import { backedUpDatabases } from "../cluster/index.js";
import { readAppImageLock } from "../images/index.js";
import { composePlatformDelivery } from "./platform-delivery.js";
import { decideRecoveryHold, type RecoveryHold } from "./recovery-hold.js";
import {
  platformUpWithRecovery,
  recoveryHoldUp,
  renderRecoveryHold,
} from "./recovery-hold-up.js";
import { platformUp } from "./up.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../cluster/index.js");
vi.mock("../images/index.js");
vi.mock("./recovery-hold.js");
vi.mock("./platform-delivery.js");
vi.mock("./up.js");

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "corekraft.ca",
  platformHostname: "*.platform.corekraft.ca",
};
const delivering = {
  "platform-argocd-delivery": true,
  "platform-sync-window": true,
};
const vps = (features: Record<string, boolean>, values = delivery) =>
  ({
    ...fakeRepository({ name: "vps", provider: "managed", features }, "/repo"),
    chartDelivery: values,
  }) as Repository;
const frontendHeld: RecoveryHold = {
  held: true,
  blockers: [
    {
      subject: "frontend",
      reason: "the images of frontend are not copied yet, so the hold stays",
      clearedBy: "kore images copy-app --environment vps --service frontend",
    },
  ],
};
const runner = fakeRunner().runner;
const locks = { chartLock: "c.lock.json", templateLock: undefined };

beforeEach(() => {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      (environment.features as Record<string, boolean> | undefined)?.[flag] ===
      true,
  );
  vi.mocked(decideRecoveryHold).mockResolvedValue(frontendHeld);
  vi.mocked(backedUpDatabases).mockResolvedValue([]);
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);
  vi.mocked(composePlatformDelivery).mockImplementation(async (repo) => repo);
  vi.mocked(platformUp).mockResolvedValue(undefined);
});

test("an ordinary up, or a recover with platform-argocd-delivery off, creates no hold and asks nothing", async () => {
  const repository = vps(delivering);
  const off = vps({ "platform-sync-window": true });

  expect(await recoveryHoldUp(repository, runner, undefined)).toEqual({
    repository,
  });
  expect(await recoveryHoldUp(off, runner, true)).toEqual({ repository: off });
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover refuses while platform-sync-window is off, and while no chart delivery is composed", async () => {
  await expect(
    recoveryHoldUp(vps({ "platform-argocd-delivery": true }), runner, true),
  ).rejects.toThrow("--recover needs platform-sync-window on in vps");
  await expect(
    recoveryHoldUp(
      { ...vps(delivering), chartDelivery: undefined },
      runner,
      true,
    ),
  ).rejects.toThrow("pass the platform-charts.lock.json");
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover sets maintenanceHold on the delivery values, and keeps the decision's blockers", async () => {
  const outcome = await recoveryHoldUp(vps(delivering), runner, true);

  expect(outcome.repository.chartDelivery).toEqual({
    ...delivery,
    maintenanceHold: true,
  });
  expect(outcome.hold).toEqual(frontendHeld);
});

test("a recover reads the backed-up databases only while database-backups is on, and never counts one restored", async () => {
  vi.mocked(backedUpDatabases).mockResolvedValue(["app"]);
  await recoveryHoldUp(vps(delivering), runner, true);
  expect(backedUpDatabases).not.toHaveBeenCalled();

  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      flag === "database-backups" ||
      (environment.features as Record<string, boolean>)[flag] === true,
  );
  await recoveryHoldUp(
    vps({ ...delivering, "database-backups": true }),
    runner,
    true,
  );
  const decision = vi.mocked(decideRecoveryHold).mock.calls.at(-1)![0];
  expect(decision.backedUpDatabases).toEqual(["app"]);
  await expect(decision.isRestored("app")).resolves.toBe(false);
});

test("every service in the app image lock counts as uncopied, and none counts without a lock", async () => {
  vi.mocked(readAppImageLock).mockResolvedValueOnce({
    version: 1,
    services: { frontend: {} as never, bff: {} as never },
  });
  await recoveryHoldUp(vps(delivering), runner, true);
  const [withLock] = vi.mocked(decideRecoveryHold).mock.calls[0]!;
  await expect(withLock.uncopiedServices()).resolves.toEqual([
    "frontend",
    "bff",
  ]);

  await recoveryHoldUp(vps(delivering), runner, true);
  const [withoutLock] = vi.mocked(decideRecoveryHold).mock.calls[1]!;
  await expect(withoutLock.uncopiedServices()).resolves.toEqual([]);
});

test("the rendered hold names each blocker with the command that clears it, and says nothing lifts it when none is recorded", () => {
  expect(renderRecoveryHold("vps", frontendHeld)).toBe(
    [
      "Recovery hold is on in vps: Argo CD denies every sync in the configuration AppProject until the hold lifts. Still holding:",
      "- the images of frontend are not copied yet, so the hold stays. Clear it with: kore images copy-app --environment vps --service frontend",
      "Nothing lifts the hold yet, so it stays after this run.",
    ].join("\n"),
  );
  expect(renderRecoveryHold("vps", { held: false })).toContain(
    "no blocker is recorded. Nothing lifts the hold yet",
  );
});

test("an ordinary platform up reports nothing and brings the platform up with recover unset", async () => {
  const repository = vps(delivering);
  const report = vi.fn();

  await platformUpWithRecovery(repository, runner, locks, false, report);

  expect(platformUp).toHaveBeenCalledWith(repository, runner, {
    recover: false,
  });
  expect(report).not.toHaveBeenCalled();
});

test("a recover reports each blocker before the platform is brought up, with the repository that carries the hold", async () => {
  const report = vi.fn();
  vi.mocked(platformUp).mockImplementation(() => {
    expect(report).toHaveBeenCalledOnce();
    return Promise.resolve();
  });

  await platformUpWithRecovery(vps(delivering), runner, locks, true, report);

  expect(report).toHaveBeenCalledWith(renderRecoveryHold("vps", frontendHeld));
  expect(platformUp).toHaveBeenCalledWith(
    expect.objectContaining({
      chartDelivery: expect.objectContaining({ maintenanceHold: true }),
    }),
    runner,
    { recover: true },
  );
});
