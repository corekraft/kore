import { beforeEach, expect, test, vi } from "vitest";
import type { ChartDeliveryValues, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  holdDelivery,
  platformUpWithRecovery,
} from "./platform-up-recovery.js";
import {
  composePlatformDelivery,
  type DeliveryLocks,
} from "./platform-delivery.js";
import { recoveryHoldFor, renderRecoveryHold } from "./recovery-hold-up.js";
import type { RecoveryHold } from "./recovery-hold.js";
import { fakeRepository } from "./platform-support.js";
import { platformUp } from "./up.js";

vi.mock("./platform-delivery.js");
vi.mock("./recovery-hold-up.js");
vi.mock("./up.js");

const runner = {} as Runner;
const locks: DeliveryLocks = { chartLock: "l.json", templateLock: "t.json" };
const chartDelivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
  syncWindow: true,
};
const repository = fakeRepository(
  { name: "vps", provider: "managed" },
  "/repo",
);
const composed: Repository = { ...repository, chartDelivery };
const held: RecoveryHold = {
  held: true,
  blockers: [
    {
      subject: "app",
      reason: "app is backed up but not restored yet, so the hold stays",
      clearedBy:
        "kore data restore --environment vps --from <object key of the newest backup of app>",
    },
  ],
};
const report = vi.fn();

beforeEach(() => {
  vi.mocked(renderRecoveryHold).mockReturnValue("the rendered hold");
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
});

test("an ordinary up brings the platform up on the composed delivery values, with no hold and nothing reported", async () => {
  vi.mocked(recoveryHoldFor).mockResolvedValue(undefined);

  await platformUpWithRecovery(repository, runner, locks, false, report);

  expect(platformUp).toHaveBeenCalledWith(composed, runner);
  expect(report).not.toHaveBeenCalled();
});

test("a recover refused by the hold check composes nothing and brings nothing up, so no runner call runs first", async () => {
  vi.mocked(recoveryHoldFor).mockRejectedValue(
    new Error("--recover needs platform-argocd-delivery on in vps"),
  );

  await expect(
    platformUpWithRecovery(repository, runner, locks, true, report),
  ).rejects.toThrow("--recover needs platform-argocd-delivery on in vps");
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(platformUp).not.toHaveBeenCalled();
});

test("a recover sets maintenanceHold on the composed delivery values, passes recover on, and reports the hold only after the up has applied it", async () => {
  vi.mocked(recoveryHoldFor).mockResolvedValue(held);

  await platformUpWithRecovery(repository, runner, locks, true, report);

  expect(report).toHaveBeenCalledWith("the rendered hold");
  expect(renderRecoveryHold).toHaveBeenCalledWith("vps", held);
  expect(report.mock.invocationCallOrder[0]).toBeGreaterThan(
    vi.mocked(platformUp).mock.invocationCallOrder[0]!,
  );
  const [brought, , options] = vi.mocked(platformUp).mock.calls[0]!;
  expect(brought.chartDelivery?.maintenanceHold).toBe(true);
  expect(options).toEqual({ recover: true });
});

test("a recover with no composed chart values names the chart lock to pass, and brings nothing up", async () => {
  vi.mocked(recoveryHoldFor).mockResolvedValue(held);
  vi.mocked(composePlatformDelivery).mockResolvedValue(repository);

  await expect(
    platformUpWithRecovery(repository, runner, locks, true, report),
  ).rejects.toThrow(
    "--recover needs the chart delivery values of vps, which are composed from --platform-chart-lock",
  );
  expect(platformUp).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});

test("holdDelivery leaves the delivery values as they are while no hold is set", () => {
  expect(holdDelivery(composed, undefined)).toBe(composed);
});

test("holdDelivery sets maintenanceHold beside the values it keeps when a hold is set", () => {
  expect(holdDelivery(composed, held)).toEqual({
    ...composed,
    chartDelivery: { ...chartDelivery, maintenanceHold: true },
  });
});
