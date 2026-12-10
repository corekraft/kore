import { describe, expect, it } from "vitest";
import {
  componentGates,
  editsMapping,
  type Component,
  type ComponentReader,
} from "./component-reach.js";

const ENTRY = "tools/kore/src/cluster/canary-prober-main.ts";
const PROBE = "tools/kore/src/cluster/canary-probe.ts";
const BARREL = "tools/kore/src/cluster/index.ts";
const APP = "tools/kore/src/app/app.ts";
const OTHER = "tools/kore/src/cli/cli.ts";
const OFF = new Set(["canary-prober"]);
const PROBER: Component = {
  name: "kore-canary-prober",
  flag: "canary-prober",
  entry: ENTRY,
};

const readerOf = (
  graph: Record<string, readonly string[] | undefined>,
): ComponentReader => ({
  components: () => [PROBER],
  sources: () => Object.keys(graph),
  importsOf: (path) => graph[path],
});

const ONLY_THE_ENTRY = {
  [ENTRY]: ["./canary-probe.js"],
  [PROBE]: [],
};

const gate = {
  file: PROBE,
  component: "kore-canary-prober",
  flag: "canary-prober",
};

describe("componentGates accepts a file that only an off component reaches", () => {
  it("gates a changed file that only the component's entry imports", () => {
    expect(
      componentGates([PROBE], OFF, readerOf(ONLY_THE_ENTRY)),
    ).toStrictEqual([gate]);
  });

  it("gates every changed file when each one is reached only through the off component", () => {
    const log = "tools/kore/src/cluster/canary-log.ts";
    const graph = {
      [ENTRY]: ["./canary-probe.js", "./canary-log.js"],
      [PROBE]: [],
      [log]: [],
    };
    expect(componentGates([PROBE, log], OFF, readerOf(graph))).toHaveLength(2);
  });

  it("is empty when no changed file is given", () => {
    expect(componentGates([], OFF, readerOf(ONLY_THE_ENTRY))).toStrictEqual([]);
  });
});

describe("componentGates refuses a file that some other code can reach", () => {
  it("refuses a file that a component with no off flag reaches", () => {
    const graph = {
      ...ONLY_THE_ENTRY,
      [APP]: ["../cluster/canary-probe.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph))).toStrictEqual([]);
  });

  it("refuses a file that a domain barrel re-exports", () => {
    const graph = {
      [ENTRY]: ["./canary-probe.js"],
      [PROBE]: [],
      [BARREL]: ["./canary-probe.js"],
      [OTHER]: ["../cluster/index.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph))).toStrictEqual([]);
  });

  it("refuses a file when something imports the component's entry", () => {
    const graph = {
      ...ONLY_THE_ENTRY,
      [APP]: ["../cluster/canary-prober-main.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph))).toStrictEqual([]);
  });

  it("refuses an import cycle that no component's entry starts", () => {
    const left = "tools/kore/src/cluster/left.ts";
    const right = "tools/kore/src/cluster/right.ts";
    const graph = {
      [ENTRY]: ["./left.js"],
      [left]: ["./right.js", "./canary-probe.js"],
      [right]: ["./left.js"],
      [PROBE]: ["./right.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph))).toStrictEqual([]);
  });
});

describe("componentGates refuses when the flag or the reach cannot be read", () => {
  it("refuses when the component's flag is not off, for example on in one environment", () => {
    expect(
      componentGates([PROBE], new Set(), readerOf(ONLY_THE_ENTRY)),
    ).toStrictEqual([]);
  });

  it("refuses when the catalog's components cannot be read", () => {
    expect(
      componentGates([PROBE], OFF, {
        ...readerOf(ONLY_THE_ENTRY),
        components: () => undefined,
      }),
    ).toStrictEqual([]);
  });

  it("refuses when the imports of one source cannot be read", () => {
    const graph = { ...ONLY_THE_ENTRY, [APP]: undefined };
    expect(componentGates([PROBE], OFF, readerOf(graph))).toStrictEqual([]);
  });

  it("refuses when a changed file is missing from the source list", () => {
    expect(
      componentGates(
        ["tools/kore/src/cluster/missing.ts"],
        OFF,
        readerOf(ONLY_THE_ENTRY),
      ),
    ).toStrictEqual([]);
  });

  it("is empty when one changed file is reached by no off component", () => {
    expect(
      componentGates(
        [PROBE, OTHER],
        OFF,
        readerOf({ ...ONLY_THE_ENTRY, [OTHER]: [] }),
      ),
    ).toStrictEqual([]);
  });
});

describe("editsMapping names the files that define the component, so a change to them is never gated", () => {
  it("is true for a catalog, image, chart, or package edit", () => {
    expect(editsMapping(["infra/catalog/components.yaml"])).toBe(true);
    expect(editsMapping(["infra/catalog/approved-images.yaml"])).toBe(true);
    expect(editsMapping(["images/canary-prober/Dockerfile"])).toBe(true);
    expect(editsMapping(["infra/charts/canary-prober/values.yaml"])).toBe(true);
    expect(editsMapping(["tools/kore/package.json"])).toBe(true);
  });

  it("is false for an edit to ordinary source", () => {
    expect(editsMapping([PROBE])).toBe(false);
  });
});
