import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  absolute,
  chartDeliveryValues,
  componentValues,
  helmInstalledComponents,
} from "../config/index.js";
import { canaryProberValueText } from "./canary-prober-values.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./backup-facts-values.js");
vi.mock("./canary-prober-values.js");
vi.mock("./suborg-listeners.js");

const prober = {
  charts: {
    "kore-canary-prober": {
      chart: "reg/charts/canary-prober",
      digest: `sha256:${"3".repeat(64)}`,
    },
  },
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};
const proberValues =
  '{"image":"img","baseURL":"https://undercurrent.canary.kore.internal/"}';

beforeEach(() => {
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-config-delivery" }),
  ]);
  vi.mocked(readFile).mockImplementation(async (path) =>
    path === "lock.json" ? '{"version":1,"entries":{}}' : "gateway: {}\n",
  );
  vi.mocked(chartDeliveryValues).mockReturnValue(prober);
  vi.mocked(componentValues).mockReturnValue(["local.yaml"]);
  vi.mocked(absolute).mockImplementation((_, path) => `/repo/${path}`);
  vi.mocked(canaryProberValueText).mockReturnValue(proberValues);
});

test("a delivered canary prober takes its image and page address last, as the prober helper gives them, since Argo CD never reads Helm arguments", async () => {
  const repository = {
    ...fakeRepository(),
    catalog: {
      components: [
        fakeComponent({ name: "kore-canary-prober", kind: "local-chart" }),
      ],
    },
  };
  const composed = await composeChartDelivery(repository, "lock.json");
  expect(canaryProberValueText).toHaveBeenCalledWith(
    repository,
    expect.objectContaining({ name: "kore-canary-prober" }),
  );
  expect(composed.chartDelivery?.releaseValues).toEqual({
    "kore-canary-prober": ["gateway: {}\n", proberValues],
  });
});
