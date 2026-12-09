import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runIdentityCommand } from "./identity-command.js";
import { diskChartMaterializer, exitedWithFailure } from "./identity-helm.js";
import {
  baseTree,
  context,
  headTree,
  LAYER,
  move,
  VALUES,
  portsOf,
  type Tree,
} from "./identity-values.fixtures.js";
import { probeOf } from "./identity-values-probe.js";
import { ALLOWED, CATALOG_PATH } from "./identity-values-scope.js";
import { IdentityValuesSplit } from "./identity-values.js";

const ROOT = join(import.meta.dirname, "../../../..");
const realCatalog = readFileSync(join(ROOT, CATALOG_PATH), "utf8");

function movedCatalog(): string {
  const catalog = JSON.parse(realCatalog) as {
    components: { name: string }[];
  };
  return JSON.stringify({
    components: catalog.components.map((component) =>
      component.name === ALLOWED.component
        ? { ...component, values: [ALLOWED.layer] }
        : component,
    ),
  });
}

const withReal = (base: Tree, head: Tree) =>
  new IdentityValuesSplit(
    {
      ...portsOf(base, head),
      probe: probeOf(diskChartMaterializer, runIdentityCommand),
    },
    exitedWithFailure,
  );

const realBase = (): Tree => ({
  ...baseTree(),
  [CATALOG_PATH]: JSON.stringify(JSON.parse(realCatalog)),
});
const realHead = (layer: string, extra: Tree = {}): Tree => ({
  ...headTree(),
  [CATALOG_PATH]: movedCatalog(),
  [LAYER]: layer,
  ...extra,
});
const claims = (head: Tree, base: Tree = realBase()) =>
  [...withReal(base, head).proven(move, context)].sort();

describe("IdentityValuesSplit with real helm proves the move of the disk alert thresholds", () => {
  it("claims the three paths when the layer carries the keys the chart values lost", () => {
    expect(claims(realHead('{"disk":{"fill":85}}'))).toEqual(
      [CATALOG_PATH, LAYER, VALUES].sort(),
    );
  });

  it.each([
    ["a changed number", '{"disk":{"fill":70}}'],
    ["a number turned into a string", '{"disk":{"fill":"85"}}'],
    ["a dropped key", "{}"],
    ["an added key", '{"disk":{"fill":85,"extra":1}}'],
  ])("claims nothing for %s", (_name, layer) => {
    expect(claims(realHead(layer))).toEqual([]);
  });

  it("claims nothing when helm cannot read the chart", () => {
    const head = realHead('{"disk":{"fill":85}}', {
      [`${ALLOWED.chart}/Chart.yaml`]: "name: [",
    });
    const base = { ...realBase(), [`${ALLOWED.chart}/Chart.yaml`]: "name: [" };
    expect(claims(head, base)).toEqual([]);
  });
});
