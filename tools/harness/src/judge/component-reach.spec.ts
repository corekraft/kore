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
      componentGates([PROBE], OFF, readerOf(ONLY_THE_ENTRY)).gates,
    ).toStrictEqual([gate]);
  });

  it("gates every changed file when each one is reached only through the off component", () => {
    const log = "tools/kore/src/cluster/canary-log.ts";
    const graph = {
      [ENTRY]: ["./canary-probe.js", "./canary-log.js"],
      [PROBE]: [],
      [log]: [],
    };
    expect(
      componentGates([PROBE, log], OFF, readerOf(graph)).gates,
    ).toHaveLength(2);
  });

  it("is empty when no changed file is given", () => {
    expect(componentGates([], OFF, readerOf(ONLY_THE_ENTRY))).toStrictEqual({
      gates: [],
    });
  });
});

describe("componentGates refuses a file that some other code can reach", () => {
  it("refuses a file that a component with no off flag reaches", () => {
    const graph = {
      ...ONLY_THE_ENTRY,
      [APP]: ["../cluster/canary-probe.js"],
    };
    const reader = {
      ...readerOf(graph),
      components: () => [
        PROBER,
        { name: "kore-cli", flag: "always-on", entry: APP },
      ],
    };
    expect(componentGates([PROBE], OFF, reader).gates).toStrictEqual([]);
  });

  it("refuses a file that a domain barrel re-exports", () => {
    const graph = {
      [ENTRY]: ["./canary-probe.js"],
      [PROBE]: [],
      [BARREL]: ["./canary-probe.js"],
      [OTHER]: ["../cluster/index.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph)).gates).toStrictEqual(
      [],
    );
  });

  it("refuses a file when something imports the component's entry", () => {
    const graph = {
      ...ONLY_THE_ENTRY,
      [APP]: ["../cluster/canary-prober-main.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph)).gates).toStrictEqual(
      [],
    );
  });

  it("refuses a file in an import cycle, even when the component's entry starts it", () => {
    const left = "tools/kore/src/cluster/left.ts";
    const right = "tools/kore/src/cluster/right.ts";
    const graph = {
      [ENTRY]: ["./left.js"],
      [left]: ["./right.js", "./canary-probe.js"],
      [right]: ["./left.js"],
      [PROBE]: ["./right.js"],
    };
    expect(componentGates([PROBE], OFF, readerOf(graph)).gates).toStrictEqual(
      [],
    );
  });
});

describe("componentGates refuses when the flag or the reach cannot be read, and names the failed read", () => {
  it("refuses when the component's flag is not off, for example on in one environment", () => {
    expect(
      componentGates([PROBE], new Set(), readerOf(ONLY_THE_ENTRY)).gates,
    ).toStrictEqual([]);
  });

  it("names the catalog when the components cannot be read", () => {
    const check = componentGates([PROBE], OFF, {
      ...readerOf(ONLY_THE_ENTRY),
      components: () => undefined,
    });
    expect(check.gates).toStrictEqual([]);
    expect(check.unreadable).toContain("component catalog");
  });

  it("names the source list when the sources cannot be read", () => {
    const check = componentGates([PROBE], OFF, {
      ...readerOf(ONLY_THE_ENTRY),
      sources: () => undefined,
    });
    expect(check.gates).toStrictEqual([]);
    expect(check.unreadable).toContain("source list");
  });

  it("names the source whose imports cannot be read", () => {
    const graph = { ...ONLY_THE_ENTRY, [APP]: undefined };
    const check = componentGates([PROBE], OFF, readerOf(graph));
    expect(check.gates).toStrictEqual([]);
    expect(check.unreadable).toContain(APP);
  });

  it("names the relative import that resolves outside the source list", () => {
    const graph = {
      [ENTRY]: ["./canary-probe.js", "./data.json"],
      [PROBE]: [],
    };
    const check = componentGates([PROBE], OFF, readerOf(graph));
    expect(check.gates).toStrictEqual([]);
    expect(check.unreadable).toContain(`${ENTRY} imports ./data.json`);
  });

  it("names a changed file that is missing from the source list", () => {
    const missing = "tools/kore/src/cluster/missing.ts";
    const check = componentGates([missing], OFF, readerOf(ONLY_THE_ENTRY));
    expect(check.gates).toStrictEqual([]);
    expect(check.unreadable).toContain(missing);
  });
});

describe("componentGates decides a shared entry by every component that runs it", () => {
  it("refuses a file that two components sharing one entry reach, when one of them has no off flag", () => {
    const twin = {
      name: "kore-canary-twin",
      flag: "always-on",
      entry: ENTRY,
    };
    const reader = {
      ...readerOf(ONLY_THE_ENTRY),
      components: () => [PROBER, twin],
    };
    expect(componentGates([PROBE], OFF, reader).gates).toStrictEqual([]);
  });

  it("gates a file that two components sharing one entry reach, when both flags are off", () => {
    const twin = {
      name: "kore-canary-twin",
      flag: "canary-twin",
      entry: ENTRY,
    };
    const reader = {
      ...readerOf(ONLY_THE_ENTRY),
      components: () => [PROBER, twin],
    };
    expect(
      componentGates([PROBE], new Set(["canary-prober", "canary-twin"]), reader)
        .gates,
    ).toHaveLength(1);
  });
});

describe("componentGates refuses without a reason when other code reaches the file", () => {
  it("gives no reason when the file is reached by other code, which is a finding, not a failed read", () => {
    const graph = {
      ...ONLY_THE_ENTRY,
      [APP]: ["../cluster/canary-probe.js"],
    };
    expect(
      componentGates([PROBE], OFF, readerOf(graph)).unreadable,
    ).toBeUndefined();
  });
  it("is empty when one changed file is reached by no off component", () => {
    expect(
      componentGates(
        [PROBE, OTHER],
        OFF,
        readerOf({ ...ONLY_THE_ENTRY, [OTHER]: [] }),
      ).gates,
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
    expect(editsMapping(["infra/environments/vps/environment.yaml"])).toBe(
      true,
    );
    expect(editsMapping([".github/workflows/release.yaml"])).toBe(true);
  });

  it("is false for an edit to ordinary source", () => {
    expect(editsMapping([PROBE])).toBe(false);
  });
});
