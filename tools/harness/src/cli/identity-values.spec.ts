import { describe, expect, it, vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import type { RenderLines } from "./identity-values-render.js";
import { CATALOG_PATH, type ValuesScope } from "./identity-values-scope.js";
import {
  IdentityValuesSplit,
  type ValuesChartRender,
  type ValuesRules,
} from "./identity-values.js";

const BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const ZERO = "0".repeat(40);
const ROOT = "infra/observability/config/";
const ALERTS = `${ROOT}values-alerts.yaml`;
const TEMPLATE = `${ROOT}templates/platform-alert-rules.yaml`;
const SPEC = "tools/kore/integration/config/vps-disk-alert-rules.spec.ts";
const FLAG = "prometheus-disk-alerts";
const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";

type Tree = Record<string, string>;

const observability = {
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
  timeout: "2m",
};

const catalogWith = (component: object): string =>
  JSON.stringify({ components: [component] });

const overlays: Tree = {
  [LOCAL]: JSON.stringify({
    features: { [FLAG]: false },
    componentValues: {},
  }),
  [VPS]: JSON.stringify({
    features: { "acme-dns01": true, [FLAG]: false },
    componentValues: {},
  }),
};

const baseTree = (): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith(observability),
  [`${ROOT}values.yaml`]: "tracing.samplingPercentage=10",
});

const headTree = (): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith({ ...observability, values: [ALERTS] }),
  [`${ROOT}values.yaml`]: "tracing.samplingPercentage=10",
  [ALERTS]: "disk.volumeFillPercent=85",
});

const CHART_SCOPE: ValuesScope = {
  component: "kore-observability-config",
  root: ROOT,
  catalogMoved: true,
  layers: [ALERTS],
};

const RENDER_FAILURE = "helm template failed (exit 1)";

function readerOf(tree: Tree): (path: string) => string {
  return (path) => {
    const text = tree[path];
    if (text === undefined) {
      throw Object.assign(new Error(`fatal: path '${path}' does not exist`), {
        exitStatus: 128,
      });
    }
    return text;
  };
}

function rulesMocksWith(scope: ValuesScope | undefined) {
  return {
    scope: vi.fn(() => scope),
    featureSetArgs: vi.fn((_features, on: readonly string[] = []) => [
      `on=${on.join(",")}`,
    ]),
    identicalModuloBaseNoise: vi.fn(
      (lines: RenderLines) => lines.base.join("\n") === lines.head.join("\n"),
    ),
  };
}

interface Options {
  scope?: ValuesScope | null;
  head?: Tree;
  headText?: string;
  headWhenFlagOn?: string;
  headError?: Error;
}

function prover(options: Options = {}) {
  const base = baseTree();
  const head = options.head ?? headTree();
  const scope =
    options.scope === null ? undefined : (options.scope ?? CHART_SCOPE);
  const mocks = rulesMocksWith(scope);
  const rules: ValuesRules = {
    catalogPath: CATALOG_PATH,
    scope: mocks.scope,
    featureSetArgs: mocks.featureSetArgs,
    identicalModuloBaseNoise: mocks.identicalModuloBaseNoise,
  };
  const renderLayers = vi.fn(
    (
      commit: string,
      root: string,
      layers: readonly string[],
      sets: readonly string[],
      readBlob: (id: string) => string,
    ): string => {
      for (const layer of ["values.yaml", ...layers]) {
        readBlob(`${commit}:${root}${layer}`);
      }
      if (commit !== HEAD) {
        return "base";
      }
      if (options.headError !== undefined) {
        throw options.headError;
      }
      if (sets.includes(`on=${FLAG}`) && options.headWhenFlagOn !== undefined) {
        return options.headWhenFlagOn;
      }
      return options.headText ?? "base";
    },
  );
  const render: ValuesChartRender = {
    renderLayers,
    templateFlags: vi.fn(() => [FLAG]),
  };
  const readOf = (commit: string) => readerOf(commit === BASE ? base : head);
  const context: IdentityContext = {
    base: BASE,
    head: HEAD,
    readBlob: (id) => {
      const [commit = "", ...path] = id.split(":");
      return readOf(commit)(path.join(":"));
    },
  };
  const unrenderable = vi.fn(
    (error: unknown) =>
      error instanceof Error && error.message.startsWith(RENDER_FAILURE),
  );
  const split = new IdentityValuesSplit(
    render,
    (commit, path) => readOf(commit)(path),
    rules,
    unrenderable,
  );
  return { split, mocks, renderLayers, context };
}

function entry(path: string, status: "A" | "D" | "M"): IdentityEntry {
  return {
    path,
    beforeMode: status === "A" ? "000000" : "100644",
    afterMode: status === "D" ? "000000" : "100644",
    before: status === "A" ? ZERO : "c".repeat(40),
    after: status === "D" ? ZERO : "d".repeat(40),
    status,
  };
}

const move = [
  entry(CATALOG_PATH, "M"),
  entry(`${ROOT}values.yaml`, "M"),
  entry(ALERTS, "A"),
];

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
