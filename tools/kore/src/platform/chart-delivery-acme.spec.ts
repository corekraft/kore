import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  acmeDns01Values,
  chartDeliveryValues,
  componentValues,
  helmInstalledComponents,
} from "../config/index.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./backup-facts-values.js");
vi.mock("./release-lock.js");
vi.mock("./suborg-listeners.js");

const delivered = {
  charts: {
    "kore-local-tls": {
      chart: "reg/charts/kore-local-tls",
      digest: "sha256:1",
    },
  },
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};
const repository = {
  ...fakeRepository(),
  suborgs: ["reference"],
  foreignNames: ["shop.example.org"],
  catalog: {
    components: [
      fakeComponent({ name: "kore-local-tls", kind: "local-chart" }),
    ],
  },
};

beforeEach(() => {
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-config-delivery" }),
  ]);
  vi.mocked(readFile).mockResolvedValue('{"version":1,"entries":{}}');
  vi.mocked(chartDeliveryValues).mockReturnValue(delivered);
  vi.mocked(componentValues).mockReturnValue([]);
});

test("the platform certificate is handed the acme-dns01 values built from the suborgs and foreign names the Helm path passes, as one JSON text", async () => {
  vi.mocked(acmeDns01Values).mockReturnValue({
    zone: "example.com",
    solverZone: "example.com",
    suborgs: ["platform", "reference"],
    foreignNames: ["shop.example.org"],
  });
  const composed = await composeChartDelivery(repository, "lock.json");
  expect(acmeDns01Values).toHaveBeenCalledWith(
    repository.environment,
    "kore-local-tls",
    process.env,
    ["reference"],
    ["shop.example.org"],
  );
  expect(composed.chartDelivery?.releaseValues).toEqual({
    "kore-local-tls": [
      '{"acmeDns01":{"zone":"example.com","solverZone":"example.com","suborgs":["platform","reference"],"foreignNames":["shop.example.org"]}}',
    ],
  });
});

test("a release the Helm path hands no acme-dns01 values gets no values text, so its Application takes the chart's defaults", async () => {
  vi.mocked(acmeDns01Values).mockReturnValue(undefined);
  const composed = await composeChartDelivery(repository, "lock.json");
  expect(composed.chartDelivery?.releaseValues).toEqual({});
});
