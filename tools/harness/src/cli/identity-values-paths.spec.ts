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
const GATED = `${ROOT}values-gated.yaml`;
const FLAG = "prometheus-disk-alerts";
const DOT_SEGMENT = `${ROOT}./values-alerts.yaml`;
const DOT_FLAG_KEY = `${ROOT}./values-gated.yaml`;
const TRAILING_SLASH_CHART = "infra/observability/config/";

const observability: CatalogComponent = {
  name: COMPONENT,
  kind: "local-chart",
  chart: "infra/observability/config",
};
const mirror = (chart: string): CatalogComponent => ({
  name: "kore-observability-mirror",
  kind: "local-chart",
  chart,
});

const catalogOf = (...components: CatalogComponent[]): Catalog => ({
  components,
});
const overlayOf = (componentValues: Record<string, string[]>): Overlay => ({
  features: {},
  componentValues,
});

describe("valuesMoveScope refuses a chart path that is not in normalized form and names it", () => {
  it("refuses a second release whose chart carries a ./ segment, and names the chart", () => {
    const base = catalogOf(observability, mirror("infra/observability/config"));
    const head = catalogOf(
      { ...observability, values: [ALERTS] },
      mirror("./infra/observability/config"),
    );
    expect(() => valuesMoveScope([CATALOG_PATH], base, head)).toThrow(
      '"./infra/observability/config"',
    );
  });

  it("refuses a chart path with a slash at the end, and names the chart", () => {
    const base = catalogOf(observability);
    const head = catalogOf({
      ...observability,
      chart: TRAILING_SLASH_CHART,
      values: [ALERTS],
    });
    expect(() => valuesMoveScope([CATALOG_PATH], base, head)).toThrow(
      `"${TRAILING_SLASH_CHART}"`,
    );
  });
});

describe("valuesMoveScope refuses a values path or a valuesFlags key that is not in normalized form and names it", () => {
  it("refuses a values path with a ./ segment and names the path", () => {
    const base = catalogOf(observability);
    const head = catalogOf({ ...observability, values: [DOT_SEGMENT] });
    expect(() => valuesMoveScope([CATALOG_PATH], base, head)).toThrow(
      `"${DOT_SEGMENT}"`,
    );
  });

  it("refuses a values path with a slash at the end and names the path", () => {
    const slashed = `${ALERTS}/`;
    const base = catalogOf(observability);
    const head = catalogOf({ ...observability, values: [slashed] });
    expect(() => valuesMoveScope([CATALOG_PATH], base, head)).toThrow(
      `"${slashed}"`,
    );
  });

  it("refuses a valuesFlags key the head respells with a ./ segment, and names the key", () => {
    const base = catalogOf({
      ...observability,
      values: [ALERTS, GATED],
      valuesFlags: { [GATED]: FLAG },
    });
    const head = catalogOf({
      ...observability,
      values: [ALERTS, DOT_FLAG_KEY],
      valuesFlags: { [DOT_FLAG_KEY]: FLAG },
    });
    expect(() => valuesMoveScope([CATALOG_PATH], base, head)).toThrow(
      `"${DOT_FLAG_KEY}"`,
    );
  });
});

describe("layersAt refuses a valuesFlags key that is not in normalized form and names it", () => {
  it("throws naming the key rather than matching it to the gated layer", () => {
    const component = {
      ...observability,
      values: [GATED],
      valuesFlags: { [DOT_FLAG_KEY]: FLAG },
    };
    expect(() => layersAt(component, [], {}, ROOT)).toThrow(
      `"${DOT_FLAG_KEY}"`,
    );
  });
});

describe("layersOfOthers refuses an overlay value that is not in normalized form and names it", () => {
  it("throws naming the overlay value rather than reporting it as consumed", () => {
    const overlays = [overlayOf({ prometheus: [DOT_SEGMENT] })];
    expect(() => layersOfOthers(COMPONENT, [], overlays)).toThrow(
      `"${DOT_SEGMENT}"`,
    );
  });
});
