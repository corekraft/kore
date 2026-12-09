import { describe, expect, it } from "vitest";
import {
  ALLOWED,
  catalogGainsLayer,
  overlayLeavesAlone,
} from "./identity-values-scope.js";

const component = {
  name: ALLOWED.component,
  namespace: "observability",
  kind: "local-chart",
  chart: ALLOWED.chart,
  timeout: "2m",
  helm: { wait: false },
};
const other = { name: "grafana", kind: "helm", chart: "grafana" };
const base = (...changes: object[]) =>
  JSON.stringify({
    components: [Object.assign({}, component, ...changes), other],
  });
const head = (...changes: object[]) =>
  base({ values: [ALLOWED.layer] }, ...changes);

describe("catalogGainsLayer proves the catalog gains the one layer and nothing else", () => {
  it("accepts a catalog whose chart component gains only the layer", () => {
    expect(catalogGainsLayer(base(), head())).toBe(true);
  });

  it.each([
    ["valuesFlags", { valuesFlags: { "a/b.yaml": "flag" } }],
    ["patches", { patches: [{ target: "x" }] }],
    ["owner", { owner: "argocd" }],
    ["values", { values: ["a.yaml"] }],
  ])("refuses a base component that already has %s", (_name, extra) => {
    expect(catalogGainsLayer(base(extra), head(extra))).toBe(false);
  });

  it("refuses a base component that is not a local chart", () => {
    expect(
      catalogGainsLayer(base({ kind: "helm" }), head({ kind: "helm" })),
    ).toBe(false);
  });

  it.each([
    ["a second layer", { values: [ALLOWED.layer, "a.yaml"] }],
    ["a valuesFlags key", { valuesFlags: { "a.yaml": "flag" } }],
    ["a patches key", { patches: [] }],
    ["an owner key", { owner: "kore" }],
    ["another timeout", { timeout: "9m" }],
  ])("refuses a head component that gains %s", (_name, extra) => {
    expect(catalogGainsLayer(base(), head(extra))).toBe(false);
  });

  it("refuses a head that changes another component", () => {
    const changed = JSON.stringify({
      components: [
        { ...component, values: [ALLOWED.layer] },
        { ...other, chart: "grafana-2" },
      ],
    });
    expect(catalogGainsLayer(base(), changed)).toBe(false);
  });

  it("refuses a head that adds a component", () => {
    const added = JSON.parse(head()) as { components: object[] };
    added.components.push({ name: "extra", kind: "helm" });
    expect(catalogGainsLayer(base(), JSON.stringify(added))).toBe(false);
  });

  it("refuses a catalog where a second component names the chart", () => {
    const twin = { ...other, name: "twin", chart: ALLOWED.chart };
    const withTwin = (text: string) => {
      const catalog = JSON.parse(text) as { components: object[] };
      return JSON.stringify({ components: [...catalog.components, twin] });
    };
    expect(catalogGainsLayer(withTwin(base()), withTwin(head()))).toBe(false);
  });

  it("refuses a catalog that does not name the component", () => {
    const empty = JSON.stringify({ components: [other] });
    expect(catalogGainsLayer(empty, empty)).toBe(false);
  });

  it.each([
    ["not JSON", "components: [", head()],
    ["a missing object", "null", head()],
    ["a list", "[]", head()],
    ["no components list", "{}", head()],
  ])("refuses a base that is %s", (_name, text, headText) => {
    expect(catalogGainsLayer(text, headText)).toBe(false);
  });

  it("refuses a head that is not JSON", () => {
    expect(catalogGainsLayer(base(), "components: [")).toBe(false);
  });
});

describe("overlayLeavesAlone proves an overlay neither feeds the component nor names the layer", () => {
  const overlay = (value: object) => JSON.stringify(value);

  it("accepts an overlay with no componentValues for the component", () => {
    expect(
      overlayLeavesAlone(
        overlay({ componentValues: { grafana: ["a.yaml"] }, features: {} }),
      ),
    ).toBe(true);
  });

  it("accepts an overlay with no componentValues at all", () => {
    expect(overlayLeavesAlone(overlay({ features: {} }))).toBe(true);
  });

  it("refuses an overlay with componentValues for the component, even an empty list", () => {
    expect(
      overlayLeavesAlone(
        overlay({ componentValues: { [ALLOWED.component]: [] } }),
      ),
    ).toBe(false);
  });

  it("refuses an overlay that holds the layer path as text", () => {
    expect(overlayLeavesAlone(overlay({ note: `see ${ALLOWED.layer}` }))).toBe(
      false,
    );
  });

  it("refuses an overlay that is not JSON", () => {
    expect(overlayLeavesAlone("features: [")).toBe(false);
  });

  it("refuses an overlay whose componentValues is not an object", () => {
    expect(overlayLeavesAlone(overlay({ componentValues: [] }))).toBe(false);
  });
});
