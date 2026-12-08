import { describe, expect, it, vi } from "vitest";
import {
  ALERTS,
  BASE,
  baseTree,
  catalogWith,
  entry,
  FLAG,
  HEAD,
  headTree,
  LOCAL,
  move,
  observability,
  parsedTree,
  prover,
  RENDER_FAILURE,
  ROOT,
  SPEC,
  TEMPLATE,
  type Tree,
  VPS,
} from "./identity-values.fixtures.js";
import { CATALOG_PATH } from "./identity-values-scope.js";
import type { IdentityEntry, IdentitySplit } from "./identity-check.js";
import { unionSplit } from "./identity-values.js";

const COMPONENT = "kore-observability-config";

describe("IdentityValuesSplit proves nothing, and prints why to stderr, when a path is not normalized", () => {
  it("proves nothing and prints the refusal when the unnormalized chart path is only at base", () => {
    const base = baseTree();
    base[CATALOG_PATH] = catalogWith({ ...observability, chart: ROOT });
    const { split, context } = prover({ base, realScope: true });
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect([...split.proven(move, context)]).toEqual([]);
      expect(stderr).toHaveBeenCalledWith(
        expect.stringContaining(
          `"${ROOT}" is not in normalized form; write it as "infra/observability/config"`,
        ),
      );
    } finally {
      stderr.mockRestore();
    }
  });

  it("still reports the other comparers' entries when the values split proves nothing", () => {
    const base = baseTree();
    base[CATALOG_PATH] = catalogWith({ ...observability, chart: ROOT });
    const { split, context } = prover({ base, realScope: true });
    const chartEntry: IdentityEntry = entry(
      "infra/other/templates/a.yaml",
      "M",
    );
    const chart: IdentitySplit = {
      proven: () => new Set([chartEntry.path]),
    };
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const proven = unionSplit(chart, split).proven(
        [...move, chartEntry],
        context,
      );
      expect([...proven]).toEqual([chartEntry.path]);
    } finally {
      stderr.mockRestore();
    }
  });
});

describe("IdentityValuesSplit proves a values-file move when the scope names one chart and the renders match", () => {
  it("proves the catalog, the chart's values and the new values file, and claims no other entry", () => {
    const { split, context } = prover();
    const proven = split.proven([...move, entry(SPEC, "M")], context);
    expect([...proven].sort()).toEqual(
      [ALERTS, CATALOG_PATH, `${ROOT}values.yaml`].sort(),
    );
  });

  it("does not claim a template of the chart, which the scope does not name", () => {
    const { split, context } = prover();
    const proven = split.proven([...move, entry(TEMPLATE, "M")], context);
    expect(proven.has(TEMPLATE)).toBe(false);
    expect(proven.has(ALERTS)).toBe(true);
  });

  it("compares the two base renders with each other and with the head render", () => {
    const { split, context, mocks } = prover();
    split.proven(move, context);
    expect(mocks.identicalModuloBaseNoise).toHaveBeenCalledWith({
      baseFirst: ["base"],
      baseSecond: ["base"],
      base: ["base"],
      head: ["base"],
    });
  });
});

describe("IdentityValuesSplit proves nothing when the scope names no single chart", () => {
  it("proves nothing and renders nothing", () => {
    const { split, context, renderLayers } = prover({ scope: null });
    expect([...split.proven(move, context)]).toEqual([]);
    expect(renderLayers).not.toHaveBeenCalled();
  });
});

describe("IdentityValuesSplit fails closed on a threshold that shows only with the gating flag on", () => {
  it("is different when the head render differs only with prometheus-disk-alerts on", () => {
    const { split, context, renderLayers } = prover({
      headWhenFlagOn: "base-without-threshold",
    });
    expect([...split.proven(move, context)]).toEqual([]);
    expect(renderLayers).toHaveBeenCalledWith(
      HEAD,
      ROOT,
      ["values-alerts.yaml"],
      [`on=${FLAG}`],
      expect.any(Function),
    );
  });

  it("is different when the head changes a threshold in every variant", () => {
    const { split, context } = prover({ headText: "changed" });
    expect([...split.proven(move, context)]).toEqual([]);
  });
});

describe("IdentityValuesSplit fails closed on a values layer gated by a valuesFlags flag that no template reads", () => {
  const gatedHead = (): Tree => {
    const head = headTree();
    head[CATALOG_PATH] = catalogWith({
      ...observability,
      values: [ALERTS],
      valuesFlags: { [ALERTS]: FLAG },
    });
    return head;
  };

  it("is different when the head render differs only with the valuesFlags gate on", () => {
    const { split, context, renderLayers } = prover({
      head: gatedHead(),
      templateFlags: [],
      gated: [FLAG],
      headWhenFlagOn: "base-without-threshold",
    });
    expect([...split.proven(move, context)]).toEqual([]);
    expect(renderLayers).toHaveBeenCalledWith(
      HEAD,
      ROOT,
      ["values-alerts.yaml"],
      [`on=${FLAG}`],
      expect.any(Function),
    );
  });

  it("is identical when the head render matches the base with the valuesFlags gate on and off", () => {
    const { split, context } = prover({
      head: gatedHead(),
      templateFlags: [],
      gated: [FLAG],
    });
    expect([...split.proven(move, context)]).toContain(ALERTS);
  });

  it("asks valuesFlagsOf for the component's flags at the base and at the head", () => {
    const { split, context, mocks } = prover({
      head: gatedHead(),
      templateFlags: [],
      gated: [FLAG],
    });
    split.proven(move, context);
    expect(mocks.valuesFlagsOf).toHaveBeenCalledWith(
      parsedTree(baseTree(), CATALOG_PATH),
      COMPONENT,
    );
    expect(mocks.valuesFlagsOf).toHaveBeenCalledWith(
      parsedTree(gatedHead(), CATALOG_PATH),
      COMPONENT,
    );
  });
});

describe("IdentityValuesSplit fails closed on a render or read it cannot prove", () => {
  it("is different, and not an error, when the head render fails with a render error", () => {
    const { split, context } = prover({
      headError: new Error(RENDER_FAILURE),
    });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("rethrows a failure that is not a render error", () => {
    const { split, context } = prover({
      headError: new Error("spawn helm ENOENT"),
    });
    expect(() => split.proven(move, context)).toThrow("spawn helm ENOENT");
  });

  it("is different, and not an error, when a values file the catalog lists cannot be read", () => {
    const head = headTree();
    delete head[ALERTS];
    const { split, context } = prover({ head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different, and not an error, when the head catalog cannot be read", () => {
    const head = headTree();
    delete head[CATALOG_PATH];
    const { split, context } = prover({ head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different when layersAt cannot place an overlay's values file under the chart root", () => {
    const head = headTree();
    head[VPS] = JSON.stringify({
      features: { "acme-dns01": true, [FLAG]: false },
      componentValues: {
        [COMPONENT]: ["infra/environments/vps/values/x.yaml"],
      },
    });
    head["infra/environments/vps/values/x.yaml"] = "disk.volumeFillPercent=1";
    const outside = "infra/environments/vps/values/x.yaml";
    const { split, context, mocks } = prover({
      head,
      layersAt: (_component, overlayValues) =>
        overlayValues.includes(outside) ? undefined : [],
    });
    expect([...split.proven(move, context)]).toEqual([]);
    expect(mocks.layersAt).toHaveBeenCalledWith(
      expect.objectContaining({ name: COMPONENT }),
      [outside],
      { "acme-dns01": true, [FLAG]: false },
      ROOT,
    );
  });
});

describe("IdentityValuesSplit renders the way kore does, for each overlay and each gating flag", () => {
  it("passes each overlay's flags to the flag arguments, with and without the gating flag on, for local and vps", () => {
    const { split, context, mocks } = prover();
    split.proven(move, context);
    expect(mocks.featureSetArgs).toHaveBeenCalledWith({ [FLAG]: false }, []);
    expect(mocks.featureSetArgs).toHaveBeenCalledWith({ [FLAG]: false }, [
      FLAG,
    ]);
    expect(mocks.featureSetArgs).toHaveBeenCalledWith(
      { "acme-dns01": true, [FLAG]: false },
      [],
    );
    expect(mocks.featureSetArgs).toHaveBeenCalledWith(
      { "acme-dns01": true, [FLAG]: false },
      [FLAG],
    );
  });

  it("hands the layers that layersAt returns for each commit to the chart render", () => {
    const { split, context, renderLayers, mocks } = prover();
    split.proven(move, context);
    expect(mocks.layersAt).toHaveBeenCalledWith(
      expect.objectContaining({ name: COMPONENT }),
      [],
      expect.objectContaining({ [FLAG]: false }),
      ROOT,
    );
    expect(renderLayers).toHaveBeenCalledWith(
      BASE,
      ROOT,
      [],
      expect.any(Array),
      expect.any(Function),
    );
    expect(renderLayers).toHaveBeenCalledWith(
      HEAD,
      ROOT,
      ["values-alerts.yaml"],
      expect.any(Array),
      expect.any(Function),
    );
  });
});

describe("IdentityValuesSplit proves nothing when layersOfOthers reports the changed file as consumed", () => {
  it("is different, and renders nothing, when another component consumes a changed file", () => {
    const { split, context, renderLayers, mocks } = prover({
      consumed: [ALERTS],
    });
    expect([...split.proven(move, context)]).toEqual([]);
    expect(renderLayers).not.toHaveBeenCalled();
    expect(mocks.layersOfOthers).toHaveBeenCalledWith(
      COMPONENT,
      [
        parsedTree(baseTree(), CATALOG_PATH),
        parsedTree(headTree(), CATALOG_PATH),
      ],
      [
        parsedTree(baseTree(), LOCAL),
        parsedTree(baseTree(), VPS),
        parsedTree(headTree(), LOCAL),
        parsedTree(headTree(), VPS),
      ],
    );
  });

  it("proves the changed file when layersOfOthers reports no other consumer", () => {
    const { split, context, mocks } = prover();
    expect([...split.proven(move, context)]).toContain(ALERTS);
    expect(mocks.layersOfOthers).toHaveBeenCalledTimes(1);
  });
});
