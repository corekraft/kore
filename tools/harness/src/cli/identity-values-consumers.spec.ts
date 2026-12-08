import { describe, expect, it } from "vitest";
import {
  type Catalog,
  type CatalogComponent,
  layersOfOthers,
  type Overlay,
} from "./identity-values-scope.js";

const COMPONENT = "kore-observability-config";
const ROOT = "infra/observability/config/";
const ALERTS = `${ROOT}values-alerts.yaml`;
const FLAG = "prometheus-disk-alerts";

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
  features: { [FLAG]: false },
  componentValues,
});
const NO_OVERLAYS: readonly Overlay[] = [];

describe("layersOfOthers reports a file that another component consumes", () => {
  it("reports a file another component lists in its values at the base", () => {
    const base = catalogOf(observability, {
      ...prometheus,
      values: [ALERTS],
    });
    const head = catalogOf({ ...observability, values: [ALERTS] }, prometheus);
    expect(
      layersOfOthers(COMPONENT, [base, head], NO_OVERLAYS).has(ALERTS),
    ).toBe(true);
  });

  it("reports a file another component lists in its values at the head", () => {
    const head = catalogOf(
      { ...observability, values: [ALERTS] },
      { ...prometheus, values: [ALERTS] },
    );
    expect(layersOfOthers(COMPONENT, [head], NO_OVERLAYS).has(ALERTS)).toBe(
      true,
    );
  });

  it("reports a file an overlay at the base lists under another component", () => {
    const overlays = [overlayOf({ prometheus: [ALERTS] }), overlayOf({})];
    expect(layersOfOthers(COMPONENT, [], overlays).has(ALERTS)).toBe(true);
  });

  it("reports a file an overlay at the head lists under another component", () => {
    const overlays = [overlayOf({}), overlayOf({ prometheus: [ALERTS] })];
    expect(layersOfOthers(COMPONENT, [], overlays).has(ALERTS)).toBe(true);
  });
});

describe("layersOfOthers reports nothing that only the named component consumes", () => {
  it("reports nothing for a file only the named component lists, in its catalog values or its overlay", () => {
    const catalog = catalogOf({ ...observability, values: [ALERTS] });
    const overlays = [overlayOf({ [COMPONENT]: [ALERTS] })];
    expect(layersOfOthers(COMPONENT, [catalog], overlays).size).toBe(0);
  });

  it("reports nothing when no catalog or overlay lists any layer", () => {
    const catalog = catalogOf(observability, prometheus);
    expect(layersOfOthers(COMPONENT, [catalog], [overlayOf({})]).size).toBe(0);
  });
});
