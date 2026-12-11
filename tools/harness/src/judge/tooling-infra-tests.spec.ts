import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { file } from "./tooling.fixtures.js";

describe("isTooling: a test folder under infra", () => {
  it.each([
    "infra/observability/config/tests/service-alerts.test.yaml",
    "infra/observability/config/tests/render-service-alert-rules.mjs",
    "infra/observability/config/tests/render-service-alert-rules.test.mjs",
    "infra/observability/config/tests/rendered/service-alerts.rules.yaml",
    "infra/policies/gatekeeper/tests/rbac.yaml",
    "infra/apis/postgresql/tests/contract.md",
  ])(
    "%s is tooling: a file in a test folder under infra changes no rendered manifest",
    (path) => {
      expect(isTooling(file(path))).toBe(true);
    },
  );

  it.each([
    "infra/charts/service-observability/templates/tests/test-connection.yaml",
    "infra/charts/service-observability/templates/rules.yaml",
    "infra/charts/service-observability/values.yaml",
    "infra/observability/config/files/rules/services.yaml",
    "infra/environments/local/environment.yaml",
    "infra/catalog/components.yaml",
    "infra/mytests/values.yaml",
    "infra/x/tests.yaml",
    "infra/x/tests-old/a.yaml",
    "infra/tests/values.yaml",
    "infra/apis/crossplane-functions/tests/x.yaml",
    "infra/charts/service-observability/tests/values.yaml",
    "infra/observability/config/tests/templates/x.yaml",
    "apps/web/tests/values.yaml",
    "tests/service-alerts.test.yaml",
  ])(
    "%s is product: a chart, a value file, a manifest and a Helm test template still count",
    (path) => {
      expect(isTooling(file(path))).toBe(false);
    },
  );

  it("is product when a test folder under infra is renamed from a chart template", () => {
    expect(
      isTooling(
        file(
          "infra/observability/config/tests/rules.yaml",
          [],
          "infra/charts/service-observability/templates/rules.yaml",
        ),
      ),
    ).toBe(false);
  });
});
