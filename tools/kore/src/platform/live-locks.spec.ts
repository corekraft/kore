import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { platformUpLive } from "./live-locks.js";
import { composePlatformDelivery } from "./platform-delivery.js";
import { platformUp } from "./up.js";

vi.mock("./platform-delivery.js", () => ({
  composePlatformDelivery: vi.fn(),
}));
vi.mock("./up.js", () => ({
  platformUp: vi.fn(),
}));

const repository = {
  environment: { name: "nightly" },
} as unknown as Repository;
const runner = {} as Runner;
const composed = { composed: true } as unknown as Repository;

const bothLocks = {
  KORE_PLATFORM_CHART_LOCK: "/work/platform-charts.lock.json",
  KORE_PLATFORM_TEMPLATE_LOCK: "/work/template-images.lock.json",
};

beforeEach(() => {
  vi.mocked(composePlatformDelivery).mockReset();
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  vi.mocked(platformUp).mockReset();
  vi.mocked(platformUp).mockResolvedValue(undefined);
});

describe("platformUpLive", () => {
  test("brings the platform up from the repository composed with the chart lock and the template lock in the environment", async () => {
    await platformUpLive(repository, runner, bothLocks);

    expect(composePlatformDelivery).toHaveBeenCalledWith(repository, runner, {
      chartLock: "/work/platform-charts.lock.json",
      templateLock: "/work/template-images.lock.json",
    });
    expect(platformUp).toHaveBeenCalledWith(composed, runner);
  });

  test("refuses to start with no chart lock, and names the variable and the command that fetches it", async () => {
    const { KORE_PLATFORM_CHART_LOCK: _chart, ...withoutChart } = bothLocks;

    await expect(
      platformUpLive(repository, runner, withoutChart),
    ).rejects.toThrow(/KORE_PLATFORM_CHART_LOCK[\s\S]*kore local fetch-lock/);
    expect(composePlatformDelivery).not.toHaveBeenCalled();
    expect(platformUp).not.toHaveBeenCalled();
  });

  test("refuses to start with no template lock, and names the variable and the command that fetches it", async () => {
    const { KORE_PLATFORM_TEMPLATE_LOCK: _template, ...withoutTemplate } =
      bothLocks;

    await expect(
      platformUpLive(repository, runner, withoutTemplate),
    ).rejects.toThrow(/KORE_PLATFORM_TEMPLATE_LOCK[\s\S]*gh release download/);
    expect(composePlatformDelivery).not.toHaveBeenCalled();
    expect(platformUp).not.toHaveBeenCalled();
  });
});
