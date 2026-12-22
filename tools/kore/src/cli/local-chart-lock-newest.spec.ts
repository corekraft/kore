import { beforeEach, expect, test, vi } from "vitest";
import {
  fetchMainChartLock,
  fetchNewestMainChartLock,
} from "../platform/index.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";
import {
  fakeContext,
  fakeRepository,
  parsedArgs,
  sharedRunner,
} from "./cli-support.js";
import { fetchChartLock } from "./local-chart-lock.js";

vi.mock("../platform/index.js", () => ({
  ChartPackagingError: class extends Error {},
  chartLockDrift: vi.fn(),
  chartLockDriftMessage: vi.fn(),
  composeChartDelivery: vi.fn(),
  composeGoldenPathDelivery: vi.fn(),
  composeSuborgDelivery: vi.fn(),
  upChartLockDrift: vi.fn(),
  fetchMainChartLock: vi.fn(),
  fetchNewestMainChartLock: vi.fn(),
}));
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const sha = "2f3534a7bf402e3a847e5e9597fc59a4986266bc";
const checkout = "e7a1c2b3d4f5061728394a5b6c7d8e9f00112233";

function fetchContext(parsed = parsedArgs()) {
  return fakeContext({
    command: "local",
    action: "fetch-lock",
    repository,
    parsed,
    json: false,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(stringFlag).mockImplementation(
    (_parsed, name) => ({ output: "charts.json" })[name],
  );
  vi.mocked(boolFlag).mockImplementation(
    (_parsed, name) => name === "newest-on-main",
  );
});

test("fetch-lock --newest-on-main writes the newest main lock that has an artifact, and prints the commit used, the checkout and the commits passed over", async () => {
  vi.mocked(fetchNewestMainChartLock).mockResolvedValue({
    commit: sha,
    checkout,
    path: "charts.json",
    artifact: `platform-charts.lock.json-${sha}`,
    runId: 44700515288,
    passedOver: 2,
  });
  expect(await fetchChartLock(fetchContext())).toBe(0);
  expect(fetchNewestMainChartLock).toHaveBeenCalledWith(sharedRunner, {
    root: "/repo",
    output: "charts.json",
  });
  expect(fetchMainChartLock).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith(
    {
      status: "fetched",
      commit: sha,
      checkout,
      passedOver: 2,
      path: "charts.json",
    },
    false,
  );
});

test("fetch-lock --newest-on-main with a --commit refuses, because the search picks the commit itself", async () => {
  await expect(
    fetchChartLock(fetchContext(parsedArgs({ commit: sha }))),
  ).rejects.toThrow(
    "kore local fetch-lock --newest-on-main picks the commit itself, so it takes no --commit; drop --commit, or drop --newest-on-main to fetch that commit's lock",
  );
  expect(fetchNewestMainChartLock).not.toHaveBeenCalled();
  expect(fetchMainChartLock).not.toHaveBeenCalled();
});

test("fetch-lock without --newest-on-main still fetches the checkout's HEAD lock, as before", async () => {
  vi.mocked(boolFlag).mockReturnValue(false);
  vi.mocked(fetchMainChartLock).mockResolvedValue({
    commit: sha,
    path: "charts.json",
    artifact: `platform-charts.lock.json-${sha}`,
    runId: 44700515288,
  });
  expect(await fetchChartLock(fetchContext())).toBe(0);
  expect(fetchNewestMainChartLock).not.toHaveBeenCalled();
  expect(fetchMainChartLock).toHaveBeenCalledTimes(1);
});
