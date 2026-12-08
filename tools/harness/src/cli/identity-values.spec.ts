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
  prover,
  RENDER_FAILURE,
  ROOT,
  SPEC,
  TEMPLATE,
  type Tree,
  VPS,
} from "./identity-values.fixtures.js";
import { CATALOG_PATH } from "./identity-values-scope.js";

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
    });
    expect([...split.proven(move, context)]).toContain(ALERTS);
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

  it("is different when an overlay names a values file outside the chart it renders", () => {
    const head = headTree();
    head[VPS] = JSON.stringify({
      features: { "acme-dns01": true, [FLAG]: false },
      componentValues: {
        "kore-observability-config": ["infra/environments/vps/values/x.yaml"],
      },
    });
    head["infra/environments/vps/values/x.yaml"] = "disk.volumeFillPercent=1";
    const { split, context } = prover({ head });
    expect([...split.proven(move, context)]).toEqual([]);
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

  it("passes each commit's catalog layers relative to the chart root", () => {
    const { split, context, renderLayers } = prover();
    split.proven(move, context);
    const layersAt = (commit: string) =>
      vi
        .mocked(renderLayers)
        .mock.calls.filter(([at]) => at === commit)
        .map(([, , layers]) => layers);
    expect(layersAt(BASE).every((layers) => layers.length === 0)).toBe(true);
    expect(layersAt(HEAD).every((layers) => layers.length === 1)).toBe(true);
    expect(layersAt(HEAD)[0]).toEqual(["values-alerts.yaml"]);
  });
});

describe("IdentityValuesSplit proves nothing when a changed file has a second consumer", () => {
  const prometheus = { name: "prometheus", kind: "helm", chart: "prometheus" };
  const catalogOf = (...components: object[]): string =>
    JSON.stringify({ components });
  const overlayOf = (componentValues: Record<string, string[]>): string =>
    JSON.stringify({ features: { [FLAG]: false }, componentValues });

  it("proves nothing when another component lists the changed file in its values at the base", () => {
    const base = baseTree();
    base[CATALOG_PATH] = catalogOf(observability, {
      ...prometheus,
      values: [ALERTS],
    });
    const head = headTree();
    head[CATALOG_PATH] = catalogOf(
      { ...observability, values: [ALERTS] },
      prometheus,
    );
    const { split, context } = prover({ base, head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("proves nothing when another component lists the changed file in its values at the head", () => {
    const head = headTree();
    head[CATALOG_PATH] = catalogOf(
      { ...observability, values: [ALERTS] },
      { ...prometheus, values: [ALERTS] },
    );
    const { split, context } = prover({ head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("proves nothing when an overlay at the base lists the changed file under another component", () => {
    const base = baseTree();
    base[VPS] = overlayOf({ prometheus: [ALERTS] });
    const { split, context } = prover({ base });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("proves nothing when an overlay at the head lists the changed file under another component", () => {
    const head = headTree();
    head[LOCAL] = overlayOf({ prometheus: [ALERTS] });
    const { split, context } = prover({ head });
    expect([...split.proven(move, context)]).toEqual([]);
  });
});
