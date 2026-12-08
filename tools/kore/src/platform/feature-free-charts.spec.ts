import { expect, test } from "vitest";
import { featureFreeCharts } from "./feature-free-charts.js";

test("only the charts whose schemas name no feature flag take none: the delivery charts, the portal, the PostgreSQL API and the canary prober", () => {
  expect([...featureFreeCharts].sort()).toEqual([
    "kore-canary-prober",
    "kore-config-delivery",
    "kore-golden-path-delivery",
    "kore-platform-backstage",
    "kore-postgresql-api",
  ]);
});
