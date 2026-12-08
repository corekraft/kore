import { describe, expect, it } from "vitest";
import { type Catalog, valuesFlagsOf } from "./identity-values-scope.js";

const catalog: Catalog = {
  components: [
    {
      name: "kore-observability-config",
      kind: "local-chart",
      chart: "infra/observability/config",
      values: [
        "infra/observability/config/values-alerts.yaml",
        "infra/observability/config/values-tracing.yaml",
      ],
      valuesFlags: {
        "infra/observability/config/values-alerts.yaml":
          "prometheus-disk-alerts",
        "infra/observability/config/values-tracing.yaml": "tracing-sampling",
      },
    },
    {
      name: "shared-layers",
      kind: "local-chart",
      chart: "infra/shared",
      values: ["infra/shared/values-a.yaml", "infra/shared/values-b.yaml"],
      valuesFlags: {
        "infra/shared/values-a.yaml": "same-flag",
        "infra/shared/values-b.yaml": "same-flag",
      },
    },
    {
      name: "ungated",
      kind: "local-chart",
      chart: "infra/ungated",
      values: ["infra/ungated/values.yaml"],
    },
  ],
};

describe("valuesFlagsOf lists the flag that gates each values layer of a component", () => {
  it("returns the flag of each gated layer, in the order the flags are listed", () => {
    expect(valuesFlagsOf(catalog, "kore-observability-config")).toEqual([
      "prometheus-disk-alerts",
      "tracing-sampling",
    ]);
  });

  it("returns a flag once for each layer that names it, so a flag two layers share is listed twice", () => {
    expect(valuesFlagsOf(catalog, "shared-layers")).toEqual([
      "same-flag",
      "same-flag",
    ]);
  });
});

describe("valuesFlagsOf lists nothing when no layer is gated", () => {
  it("returns no flag for a component whose layers carry no valuesFlags", () => {
    expect(valuesFlagsOf(catalog, "ungated")).toEqual([]);
  });

  it("returns no flag for a component the catalog does not name", () => {
    expect(valuesFlagsOf(catalog, "missing")).toEqual([]);
  });
});
