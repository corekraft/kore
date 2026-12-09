import { describe, expect, it } from "vitest";
import { type CatalogComponent, layersAt } from "./identity-values-scope.js";

const ROOT = "infra/observability/config/";
const ALERTS = `${ROOT}values-alerts.yaml`;
const FLAG = "prometheus-disk-alerts";
const component = (
  fields: Partial<CatalogComponent> = {},
): CatalogComponent => ({
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
  ...fields,
});

describe("layersAt gives the layers relative to the chart root, catalog first and then the overlay's", () => {
  it("returns the catalog layers relative to the chart root, and none when the catalog names none", () => {
    expect(layersAt(component(), [], {}, ROOT)).toEqual([]);
    expect(layersAt(component({ values: [ALERTS] }), [], {}, ROOT)).toEqual([
      "values-alerts.yaml",
    ]);
  });

  it("lists the overlay's layers after the catalog's", () => {
    expect(
      layersAt(
        component({ values: [ALERTS] }),
        [`${ROOT}values-env.yaml`],
        {},
        ROOT,
      ),
    ).toEqual(["values-alerts.yaml", "values-env.yaml"]);
  });
});

describe("layersAt keeps a gated layer only when its flag is on", () => {
  const gated = component({
    values: [ALERTS],
    valuesFlags: { [ALERTS]: FLAG },
  });

  it("drops the gated layer when its flag is off", () => {
    expect(layersAt(gated, [], { [FLAG]: false }, ROOT)).toEqual([]);
  });

  it("drops the gated layer when its flag is not among the features", () => {
    expect(layersAt(gated, [], {}, ROOT)).toEqual([]);
  });

  it("keeps the gated layer when its flag is on", () => {
    expect(layersAt(gated, [], { [FLAG]: true }, ROOT)).toEqual([
      "values-alerts.yaml",
    ]);
  });

  it("keeps an ungated layer whatever the features say", () => {
    expect(
      layersAt(component({ values: [ALERTS] }), [], { [FLAG]: false }, ROOT),
    ).toEqual(["values-alerts.yaml"]);
  });
});

describe("layersAt refuses, with undefined, a layer that lies outside the chart root", () => {
  it("returns undefined when a catalog layer lies outside the chart root", () => {
    expect(
      layersAt(
        component({ values: ["infra/other/values.yaml"] }),
        [],
        {},
        ROOT,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when an overlay layer lies outside the chart root", () => {
    expect(
      layersAt(
        component({ values: [ALERTS] }),
        ["infra/environments/vps/values/x.yaml"],
        {},
        ROOT,
      ),
    ).toBeUndefined();
  });
});

describe("layersAt refuses a listed layer that helm reads as chart content", () => {
  it.each([
    "crds/probe.yaml",
    "templates/values.yaml",
    "charts/sub/values.yaml",
    "Chart.yaml",
  ])("refuses %s in the catalog values", (relative) => {
    const listing = {
      name: "kore-observability-config",
      values: [`${ROOT}${relative}`],
    };
    expect(layersAt(listing, [], {}, ROOT)).toBeUndefined();
  });

  it("refuses it from an overlay as well", () => {
    expect(
      layersAt(
        { name: "kore-observability-config" },
        [`${ROOT}crds/probe.yaml`],
        {},
        ROOT,
      ),
    ).toBeUndefined();
  });

  it("refuses it while a flag keeps the layer off", () => {
    const listing = {
      name: "kore-observability-config",
      values: [`${ROOT}crds/probe.yaml`],
      valuesFlags: { [`${ROOT}crds/probe.yaml`]: "x-flag" },
    };
    expect(layersAt(listing, [], {}, ROOT)).toBeUndefined();
  });
});
