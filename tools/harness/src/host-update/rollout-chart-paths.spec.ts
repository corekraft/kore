import { describe, expect, it } from "vitest";
import {
  CHART_PACKAGE_SCRIPT,
  CHART_PATHS,
  CHART_SOURCES,
} from "./rollout-chart-paths.js";

describe("rollout chart paths", () => {
  it("lists the charts in the packaged names and order", () => {
    expect(Object.keys(CHART_SOURCES)).toEqual([
      "opa-authorizer",
      "kore-postgresql-api",
      "kore-policy-templates",
      "kore-policy-constraints",
      "kore-policy-sync",
      "kore-hostname-ownership-templates",
      "kore-hostname-ownership",
      "kore-external-gateway-admission-templates",
      "kore-external-gateway-admission",
      "kore-workload-defaults-templates",
      "kore-workload-defaults",
      "kore-pvc-ownership-templates",
      "kore-pvc-ownership",
      "kore-local-tls",
      "kore-agent-sandbox-runtime-classes",
      "kore-platform-config",
      "kore-canary-prober",
      "kore-signin-test-user",
      "kore-image-digest-check",
      "kore-hostname-ownership-listener-sets-templates",
      "kore-hostname-ownership-listener-sets",
    ]);
  });

  it("includes the package script among the paths it compares", () => {
    expect(CHART_PATHS).toContain(CHART_PACKAGE_SCRIPT);
    expect(CHART_PATHS).toEqual([
      CHART_PACKAGE_SCRIPT,
      ...Object.values(CHART_SOURCES),
    ]);
  });
});
