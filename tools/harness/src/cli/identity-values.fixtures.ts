import { vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import type { ChartInstall } from "./identity-helm.js";
import type { RenderLines } from "./identity-values-render.js";
import {
  type Catalog,
  CATALOG_PATH,
  type CatalogComponent,
  type Overlay,
  type ValuesScope,
} from "./identity-values-scope.js";
import type { ValuesChartRender } from "./identity-values-chart.js";
import { IdentityValuesSplit, type ValuesRules } from "./identity-values.js";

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
  namespace: "observability",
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

export function parsedTree<T>(tree: Tree, path: string): T {
  return JSON.parse(tree[path] ?? "") as T;
}

export type LayersAt = (
  component: CatalogComponent,
  overlayValues: readonly string[],
  features: Readonly<Record<string, boolean>>,
  root: string,
) => string[] | undefined;

export function rulesMocksWith(scope: ValuesScope | undefined) {
  return {
    scope: vi.fn(() => scope),
    valuesFlagsOf: vi.fn((_catalog: Catalog, _name: string): string[] => []),
    layersAt: vi.fn<LayersAt>((component, overlayValues, _features, root) =>
      [...(component.values ?? []), ...overlayValues].map((path) =>
        path.slice(root.length),
      ),
    ),
    layersOfOthers: vi.fn(
      (
        _name: string,
        _catalogs: readonly Catalog[],
        _overlays: readonly Overlay[],
      ): Set<string> => new Set<string>(),
    ),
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
  unknownFlagsAt?: string;
  gated?: string[];
  consumed?: string[];
  layersAt?: LayersAt;
  scopeError?: Error;
}

function answer(
  mocks: ReturnType<typeof rulesMocksWith>,
  options: Options,
): void {
  if (options.scopeError !== undefined) {
    const error = options.scopeError;
    mocks.scope.mockImplementation(() => {
      throw error;
    });
  }
  if (options.gated !== undefined) {
    mocks.valuesFlagsOf.mockReturnValue(options.gated);
  }
  if (options.consumed !== undefined) {
    mocks.layersOfOthers.mockReturnValue(new Set(options.consumed));
  }
  if (options.layersAt !== undefined) {
    mocks.layersAt.mockImplementation(options.layersAt);
  }
}

function flagsRead(options: Options) {
  return vi.fn((commit: string) =>
    commit === options.unknownFlagsAt
      ? undefined
      : (options.templateFlags ?? [FLAG]),
  );
}

export function prover(options: Options = {}) {
  const base = options.base ?? baseTree();
  const head = options.head ?? headTree();
  const scope =
    options.scope === null ? undefined : (options.scope ?? CHART_SCOPE);
  const mocks = rulesMocksWith(scope);
  answer(mocks, options);
  const rules: ValuesRules = {
    catalogPath: CATALOG_PATH,
    scope: mocks.scope,
    valuesFlagsOf: mocks.valuesFlagsOf,
    layersAt: mocks.layersAt,
    layersOfOthers: mocks.layersOfOthers,
    featureSetArgs: mocks.featureSetArgs,
    identicalModuloBaseNoise: mocks.identicalModuloBaseNoise,
  };
  const renderLayers = vi.fn(
    (
      commit: string,
      root: string,
      { layers }: ChartInstall,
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
    templateFlags: flagsRead(options),
  };
  const readOf = (commit: string) => readerOf(commit === BASE ? base : head);
  const overlayPaths = (commit: string): string[] =>
    Object.keys(commit === BASE ? base : head).filter((path) =>
      /^infra\/environments\/[^/]+\/environment\.yaml$/.test(path),
    );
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
    overlayPaths,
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
