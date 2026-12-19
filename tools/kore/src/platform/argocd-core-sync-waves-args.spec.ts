import { expect, test } from "vitest";
import type { ChartDeliveryValues } from "../config/index.js";
import { argocdCoreSyncWavesDeliveryArgs } from "./argocd-core-sync-waves-args.js";

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

test("the delivery values carry argocdCoreSyncWaves, so the chart is handed the argument that turns the sync wave on", () => {
  expect(
    argocdCoreSyncWavesDeliveryArgs({ ...delivery, argocdCoreSyncWaves: true }),
  ).toEqual(["--set", "argocdCoreSyncWaves=true"]);
});

test("the delivery values omit argocdCoreSyncWaves, so the chart is handed no argument and the sync wave stays off", () => {
  expect(argocdCoreSyncWavesDeliveryArgs(delivery)).toEqual([]);
});
