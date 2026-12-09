import { describe, expect, it, vi } from "vitest";
import {
  baseTree,
  CHART_YAML,
  context,
  entry,
  FULL_VALUES,
  headTree,
  LAYER,
  LAYER_TEXT,
  LOCAL,
  move,
  RENDER_FAILURE,
  ROOT,
  SLIM_VALUES,
  splitOf,
  TEMPLATE,
  VALUES,
  type Tree,
} from "./identity-values.fixtures.js";
import { ALLOWED, CATALOG_PATH } from "./identity-values-scope.js";

const claimed = (options: Parameters<typeof splitOf>[0] = {}, entries = move) =>
  [...splitOf(options).split.proven(entries, context)].sort();
const ALL = [CATALOG_PATH, LAYER, VALUES].sort();

describe("IdentityValuesSplit claims the three paths of the move when every rule holds", () => {
  it("claims the catalog, the chart values and the layer, and no other entry", () => {
    expect(claimed({}, [...move, entry(TEMPLATE, "M")])).toEqual(ALL);
  });

  it("claims only the changed paths among the three", () => {
    expect(claimed({}, [entry(CATALOG_PATH, "M"), entry(LAYER, "A")])).toEqual(
      [CATALOG_PATH, LAYER].sort(),
    );
  });

  it("claims nothing when no changed path is one of the three", () => {
    const { split, probe } = splitOf();
    expect([...split.proven([entry(TEMPLATE, "M")], context)]).toEqual([]);
    expect(probe).not.toHaveBeenCalled();
  });

  it("probes the head chart with the base values, then with the head values and the layer", () => {
    const { split, probe } = splitOf();
    split.proven(move, context);
    expect(probe).toHaveBeenNthCalledWith(1, {
      chartYaml: CHART_YAML,
      values: FULL_VALUES,
    });
    expect(probe).toHaveBeenNthCalledWith(2, {
      chartYaml: CHART_YAML,
      values: SLIM_VALUES,
      layer: LAYER_TEXT,
    });
  });
});

describe("IdentityValuesSplit claims nothing when the probe does not prove the values equal", () => {
  it("claims nothing when the two probe outputs differ", () => {
    let calls = 0;
    expect(claimed({ probe: () => `out${(calls += 1)}` })).toEqual([]);
  });

  it("claims nothing when both probe outputs are empty", () => {
    expect(claimed({ probe: () => "" })).toEqual([]);
  });

  it("claims nothing when helm fails to render", () => {
    const probe = () => {
      throw new Error(`${RENDER_FAILURE}: bad`);
    };
    expect(claimed({ probe })).toEqual([]);
  });

  it("rethrows an error that is not an expected verdict", () => {
    const probe = () => {
      throw new Error("helm is not installed");
    };
    expect(() => claimed({ probe })).toThrow("helm is not installed");
  });
});

describe("IdentityValuesSplit claims nothing when the catalog is not the one move", () => {
  const withCatalog = (text: string): Tree => ({
    ...headTree(),
    [CATALOG_PATH]: text,
  });

  it.each([
    ["no layer", baseTree()[CATALOG_PATH] as string],
    ["not JSON", "components: ["],
  ])("claims nothing when the head catalog has %s", (_name, text) => {
    expect(claimed({ head: withCatalog(text) })).toEqual([]);
  });

  it("claims nothing when the base catalog cannot be read", () => {
    const base = baseTree();
    delete base[CATALOG_PATH];
    expect(claimed({ base })).toEqual([]);
  });
});

describe("IdentityValuesSplit claims nothing when the chart tree changes beyond its values", () => {
  const changed = (path: string, content: Tree[string]): Tree => ({
    ...headTree(),
    [path]: content,
  });

  it.each([
    ["a template", `${ROOT}templates/platform-alert-rules.yaml`, "changed"],
    ["Chart.yaml", `${ROOT}Chart.yaml`, `${CHART_YAML}appVersion: 2\n`],
    ["a files/ file", `${ROOT}files/rules.txt`, "new"],
    ["a .helmignore", `${ROOT}.helmignore`, "*.md"],
    ["a crds/ file", `${ROOT}crds/x.yaml`, "kind: CustomResourceDefinition"],
  ])("claims nothing when the head changes %s", (_name, path, content) => {
    expect(claimed({ head: changed(path, content) })).toEqual([]);
  });

  it("claims nothing when the head makes values.yaml a symlink", () => {
    const head = changed(VALUES, { mode: "120000", content: "other.yaml" });
    expect(claimed({ head })).toEqual([]);
  });

  it("claims nothing when the base makes values.yaml a symlink", () => {
    const base = { ...baseTree(), [VALUES]: { mode: "120000", content: "x" } };
    expect(claimed({ base })).toEqual([]);
  });

  it("claims nothing when the chart has no values.yaml at head", () => {
    const head = headTree();
    delete head[VALUES];
    expect(claimed({ head })).toEqual([]);
  });
});

describe("IdentityValuesSplit claims nothing when the layer breaks its rules", () => {
  const withLayer = (layer: Tree[string]): Tree => ({
    ...headTree(),
    [LAYER]: layer,
  });

  it("claims nothing when the layer already exists at base", () => {
    expect(claimed({ base: { ...baseTree(), [LAYER]: LAYER_TEXT } })).toEqual(
      [],
    );
  });

  it("claims nothing when the layer is missing at head", () => {
    const head = headTree();
    delete head[LAYER];
    expect(claimed({ head })).toEqual([]);
  });

  it.each([
    ["not JSON", "disk: [\n"],
    ["a list", "[1]"],
    ["null", "null"],
    ["holding features", '{"features":{"a":true}}'],
  ])("claims nothing when the layer is %s", (_name, text) => {
    expect(claimed({ head: withLayer(text) })).toEqual([]);
  });

  it("claims nothing when the layer is a symlink", () => {
    expect(
      claimed({ head: withLayer({ mode: "120000", content: "../x" }) }),
    ).toEqual([]);
  });

  it.each(["infra/observability/alerts", "infra/observability", "infra", ""])(
    "claims nothing when %j holds a Chart.yaml at head",
    (directory) => {
      const path = directory === "" ? "Chart.yaml" : `${directory}/Chart.yaml`;
      expect(claimed({ head: { ...headTree(), [path]: CHART_YAML } })).toEqual(
        [],
      );
    },
  );
});

describe("IdentityValuesSplit claims nothing when an overlay feeds the component or names the layer", () => {
  const overlay = (value: object): Tree => ({
    [LOCAL]: JSON.stringify(value),
  });

  it.each([
    ["componentValues", { componentValues: { [ALLOWED.component]: [] } }],
    ["the layer path", { note: LAYER }],
  ])("claims nothing when a head overlay has %s", (_name, value) => {
    expect(claimed({ head: { ...headTree(), ...overlay(value) } })).toEqual([]);
  });

  it("claims nothing when a base overlay has componentValues for the component", () => {
    const base = {
      ...baseTree(),
      ...overlay({ componentValues: { [ALLOWED.component]: ["a.yaml"] } }),
    };
    expect(claimed({ base })).toEqual([]);
  });

  it("claims nothing when an overlay is not JSON", () => {
    expect(
      claimed({ head: { ...headTree(), [LOCAL]: "features: [" } }),
    ).toEqual([]);
  });
});

describe("IdentityValuesSplit claims nothing when a file it needs is unreadable", () => {
  it("claims nothing when the head chart has no Chart.yaml to probe", () => {
    const base = baseTree();
    const head = headTree();
    delete base[`${ROOT}Chart.yaml`];
    delete head[`${ROOT}Chart.yaml`];
    expect(claimed({ base, head })).toEqual([]);
  });
});

describe("IdentityValuesSplit stays silent about unrelated work", () => {
  it("does not read git when nothing it owns changed", () => {
    const readFile = vi.fn();
    const { split, ports } = splitOf();
    Object.assign(ports, { readFile });
    split.proven([entry(TEMPLATE, "M")], context);
    expect(readFile).not.toHaveBeenCalled();
  });
});
