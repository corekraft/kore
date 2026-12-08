import { vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import type { RenderLines } from "./identity-values-render.js";
import {
  CATALOG_PATH,
  layersAt,
  layersOfOthers,
  type ValuesScope,
  valuesFlagsOf,
} from "./identity-values-scope.js";
import {
  IdentityValuesSplit,
  type ValuesChartRender,
  type ValuesRules,
} from "./identity-values.js";

export const BASE = "a".repeat(40);
export const HEAD = "b".repeat(40);
export const ZERO = "0".repeat(40);
export const ROOT = "infra/observability/config/";
export const ALERTS = `${ROOT}values-alerts.yaml`;
export const TEMPLATE = `${ROOT}templates/platform-alert-rules.yaml`;
export const SPEC =
  "tools/kore/integration/config/vps-disk-alert-rules.spec.ts";
export const FLAG = "prometheus-disk-alerts";
export const LOCAL = "infra/environments/local/environment.yaml";
export const VPS = "infra/environments/vps/environment.yaml";

export type Tree = Record<string, string>;

export const observability = {
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
  timeout: "2m",
};

export const catalogWith = (component: object): string =>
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

export const baseTree = (): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith(observability),
  [`${ROOT}values.yaml`]: "tracing.samplingPercentage=10",
});

export const headTree = (): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith({ ...observability, values: [ALERTS] }),
  [`${ROOT}values.yaml`]: "tracing.samplingPercentage=10",
  [ALERTS]: "disk.volumeFillPercent=85",
});

export const CHART_SCOPE: ValuesScope = {
  component: "kore-observability-config",
  root: ROOT,
  catalogMoved: true,
  layers: [ALERTS],
};

export const RENDER_FAILURE = "helm template failed (exit 1)";

export function readerOf(tree: Tree): (path: string) => string {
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

export function rulesMocksWith(scope: ValuesScope | undefined) {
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

export interface Options {
  scope?: ValuesScope | null;
  base?: Tree;
  head?: Tree;
  headText?: string;
  headWhenFlagOn?: string;
  headError?: Error;
  templateFlags?: string[];
}

export function prover(options: Options = {}) {
  const base = options.base ?? baseTree();
  const head = options.head ?? headTree();
  const scope =
    options.scope === null ? undefined : (options.scope ?? CHART_SCOPE);
  const mocks = rulesMocksWith(scope);
  const rules: ValuesRules = {
    catalogPath: CATALOG_PATH,
    scope: mocks.scope,
    valuesFlagsOf,
    layersAt,
    layersOfOthers,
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
    templateFlags: vi.fn(() => options.templateFlags ?? [FLAG]),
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

export function entry(path: string, status: "A" | "D" | "M"): IdentityEntry {
  return {
    path,
    beforeMode: status === "A" ? "000000" : "100644",
    afterMode: status === "D" ? "000000" : "100644",
    before: status === "A" ? ZERO : "c".repeat(40),
    after: status === "D" ? ZERO : "d".repeat(40),
    status,
  };
}

export const move = [
  entry(CATALOG_PATH, "M"),
  entry(`${ROOT}values.yaml`, "M"),
  entry(ALERTS, "A"),
];
