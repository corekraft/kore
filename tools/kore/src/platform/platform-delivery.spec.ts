import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git } from "./kore-repository.js";
import { composePlatformDelivery } from "./platform-delivery.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("./chart-delivery.js");
vi.mock("./golden-path-delivery.js");
vi.mock("./kore-repository.js");
vi.mock("./suborg-delivery.js");

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(false);
});

const repository = fakeRepository();
const charts = fakeRepository({}, "/charts");
const golden = fakeRepository({}, "/golden");
const withURL = fakeRepository({}, "/url");

test("the platform delivery composes the chart lock, then the template lock on that result, then the Kore URL on that, so each release gets the repository the one before it made", async () => {
  const { runner } = fakeRunner();
  vi.mocked(composeChartDelivery).mockResolvedValue(charts);
  vi.mocked(composeGoldenPathDelivery).mockResolvedValue(golden);
  vi.mocked(composeSuborgDelivery).mockResolvedValue(withURL);

  const composed = await composePlatformDelivery(repository, runner, {
    chartLock: "charts.lock.json",
    templateLock: "templates.lock.json",
  });

  expect(composed).toBe(withURL);
  expect(composeChartDelivery).toHaveBeenCalledWith(
    repository,
    "charts.lock.json",
    undefined,
  );
  expect(composeGoldenPathDelivery).toHaveBeenCalledWith(
    charts,
    runner,
    "templates.lock.json",
  );
  expect(composeSuborgDelivery).toHaveBeenCalledWith(golden, runner);
  const [chart] = vi.mocked(composeChartDelivery).mock.invocationCallOrder;
  const [template] = vi.mocked(composeGoldenPathDelivery).mock
    .invocationCallOrder;
  const [suborg] = vi.mocked(composeSuborgDelivery).mock.invocationCallOrder;
  expect(chart).toBeLessThan(template ?? Infinity);
  expect(template).toBeLessThan(suborg ?? Infinity);
});

test("a refused chart lock stops the platform delivery before the template lock is read, so no release gets values from a partial composition", async () => {
  const { runner } = fakeRunner();
  vi.mocked(composeChartDelivery).mockRejectedValue(
    new Error("--platform-chart-lock <file> is required"),
  );

  await expect(
    composePlatformDelivery(repository, runner, {
      chartLock: undefined,
      templateLock: "templates.lock.json",
    }),
  ).rejects.toThrow("--platform-chart-lock <file> is required");
  expect(composeGoldenPathDelivery).not.toHaveBeenCalled();
  expect(composeSuborgDelivery).not.toHaveBeenCalled();
});

test("with applied-revision-header on, the platform delivery reads the checked-out commit that kore platform up runs from and hands it to the chart composition", async () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const { runner } = fakeRunner();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(composeChartDelivery).mockResolvedValue(charts);
  vi.mocked(composeGoldenPathDelivery).mockResolvedValue(golden);
  vi.mocked(composeSuborgDelivery).mockResolvedValue(withURL);

  await composePlatformDelivery(repository, runner, {
    chartLock: "charts.lock.json",
    templateLock: "templates.lock.json",
  });

  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "applied-revision-header",
  );
  expect(git).toHaveBeenCalledWith(repository, runner, ["rev-parse", "HEAD"]);
  expect(composeChartDelivery).toHaveBeenCalledWith(
    repository,
    "charts.lock.json",
    sha,
  );
});

test("with applied-revision-header off, the platform delivery reads no commit and hands the chart composition none, so the render stays unchanged", async () => {
  const { runner } = fakeRunner();
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(composeChartDelivery).mockResolvedValue(charts);
  vi.mocked(composeGoldenPathDelivery).mockResolvedValue(golden);
  vi.mocked(composeSuborgDelivery).mockResolvedValue(withURL);

  await composePlatformDelivery(repository, runner, {
    chartLock: "charts.lock.json",
    templateLock: "templates.lock.json",
  });

  expect(git).not.toHaveBeenCalled();
  expect(composeChartDelivery).toHaveBeenCalledWith(
    repository,
    "charts.lock.json",
    undefined,
  );
});
