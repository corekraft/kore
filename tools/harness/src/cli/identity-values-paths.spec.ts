import { describe, expect, it } from "vitest";
import {
  type Catalog,
  type CatalogComponent,
  CATALOG_PATH,
  layersAt,
  layersOfOthers,
  type Overlay,
  valuesMoveScope,
} from "./identity-values-scope.js";

const COMPONENT = "kore-observability-config";
const ROOT = "infra/observability/config/";
const ALERTS = `${ROOT}values-alerts.yaml`;
const UNNORMALIZED = `${ROOT}./values-alerts.yaml`;

const observability: CatalogComponent = {
  name: COMPONENT,
  kind: "local-chart",
  chart: "infra/observability/config",
};
const prometheus: CatalogComponent = {
  name: "prometheus",
  kind: "helm",
  chart: "prometheus",
};

const catalogOf = (...components: CatalogComponent[]): Catalog => ({
  components,
});
const overlayOf = (componentValues: Record<string, string[]>): Overlay => ({
  features: {},
  componentValues,
});

describe("layersAt names a layer by its normalized path", () => {
  it("returns the layer under the chart root without a ./ segment", () => {
    const component = { ...observability, values: [UNNORMALIZED] };
    expect(layersAt(component, [], {}, ROOT)).toEqual(["values-alerts.yaml"]);
  });
});

describe("layersOfOthers reports a file another component consumes under any spelling of its path", () => {
  it("reports a file another component lists in its catalog values under a ./ path", () => {
    const base = catalogOf(observability, {
      ...prometheus,
      values: [UNNORMALIZED],
    });
    expect(layersOfOthers(COMPONENT, [base], []).has(ALERTS)).toBe(true);
  });

  it("reports a file an overlay gives to another component under a ./ path", () => {
    const overlays = [overlayOf({ prometheus: [UNNORMALIZED] })];
    expect(layersOfOthers(COMPONENT, [], overlays).has(ALERTS)).toBe(true);
  });

  it("reports a file another component lists under a path that climbs out and back in", () => {
    const climbing = `${ROOT}sub/../values-alerts.yaml`;
    const base = catalogOf(observability, {
      ...prometheus,
      values: [climbing],
    });
    expect(layersOfOthers(COMPONENT, [base], []).has(ALERTS)).toBe(true);
  });
});

describe("valuesMoveScope names a moved layer by its normalized path", () => {
  it("reports the layer of the named component under its normalized path", () => {
    const base = catalogOf(observability);
    const head = catalogOf({ ...observability, values: [UNNORMALIZED] });
    expect(valuesMoveScope([CATALOG_PATH], base, head)?.layers).toEqual([
      ALERTS,
    ]);
  });
});
