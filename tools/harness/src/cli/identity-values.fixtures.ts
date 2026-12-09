import { createHash } from "node:crypto";
import { vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import { ALLOWED, CATALOG_PATH } from "./identity-values-scope.js";
import type { Probe } from "./identity-values-probe.js";
import { IdentityValuesSplit } from "./identity-values.js";

export const BASE = "a".repeat(40);
export const HEAD = "b".repeat(40);
export const ZERO = "0".repeat(40);
export const ROOT = `${ALLOWED.chart}/`;
export const VALUES = `${ROOT}values.yaml`;
export const LAYER = ALLOWED.layer;
export const TEMPLATE = `${ROOT}templates/platform-alert-rules.yaml`;
export const LOCAL = "infra/environments/local/environment.yaml";
export const RENDER_FAILURE = "helm template failed (exit 1)";

export type Entry = string | { mode: string; content: string };
export type Tree = Record<string, Entry>;

export const CHART_YAML =
  "apiVersion: v2\nname: observability\nversion: 0.1.0\n";
export const FULL_VALUES =
  '{"tracing":{"samplingPercentage":10},"disk":{"fill":85}}';
export const SLIM_VALUES = '{"tracing":{"samplingPercentage":10}}';
export const LAYER_TEXT = '{"disk":{"fill":85}}';

const component = {
  name: ALLOWED.component,
  namespace: "observability",
  kind: "local-chart",
  chart: ALLOWED.chart,
  timeout: "2m",
};
const catalog = (extra: object = {}): string =>
  JSON.stringify({
    components: [
      { ...component, ...extra },
      { name: "grafana", kind: "helm", chart: "grafana" },
    ],
  });

const shared: Tree = {
  [LOCAL]: JSON.stringify({ features: {}, componentValues: {} }),
  [`${ROOT}Chart.yaml`]: CHART_YAML,
  [`${ROOT}templates/platform-alert-rules.yaml`]: "kind: PrometheusRule\n",
};

export const baseTree = (): Tree => ({
  ...shared,
  [CATALOG_PATH]: catalog(),
  [VALUES]: FULL_VALUES,
});

export const headTree = (): Tree => ({
  ...shared,
  [CATALOG_PATH]: catalog({ values: [LAYER] }),
  [VALUES]: SLIM_VALUES,
  [LAYER]: LAYER_TEXT,
});

const contentOf = (file: Entry): string =>
  typeof file === "string" ? file : file.content;
const modeOf = (file: Entry): string =>
  typeof file === "string" ? "100644" : file.mode;

function recordOf(path: string, file: Entry): string {
  const oid = createHash("sha1").update(contentOf(file)).digest("hex");
  return `${modeOf(file)} blob ${oid}\t${path}\0`;
}

export function treeLister(tree: Tree) {
  return (path: string, recursive: boolean): string =>
    Object.entries(tree)
      .filter(([name]) => (recursive ? name.startsWith(path) : name === path))
      .map(([name, file]) => recordOf(name, file))
      .join("");
}

function missing(path: string): Error {
  return Object.assign(new Error(`fatal: path '${path}' does not exist`), {
    exitStatus: 128,
  });
}

export function portsOf(base: Tree, head: Tree) {
  const at = (commit: string): Tree => (commit === BASE ? base : head);
  const readFile = (commit: string, path: string): string => {
    const file = at(commit)[path];
    if (file === undefined) {
      throw missing(path);
    }
    return contentOf(file);
  };
  return {
    readFile,
    overlayPaths: (commit: string): string[] =>
      Object.keys(at(commit)).filter((path) =>
        /^infra\/environments\/[^/]+\/environment\.yaml$/u.test(path),
      ),
    treeOf: (commit: string, path: string, recursive: boolean): string =>
      treeLister(at(commit))(path, recursive),
  };
}

export const context: IdentityContext = {
  base: BASE,
  head: HEAD,
  readBlob: () => "",
};

export function splitOf(
  options: { base?: Tree; head?: Tree; probe?: Probe } = {},
) {
  const probe = vi.fn<Probe>(options.probe ?? (() => "same"));
  const unrenderable = (error: unknown): boolean =>
    error instanceof Error && error.message.startsWith(RENDER_FAILURE);
  const ports = {
    ...portsOf(options.base ?? baseTree(), options.head ?? headTree()),
    probe,
  };
  return { split: new IdentityValuesSplit(ports, unrenderable), probe, ports };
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
  entry(VALUES, "M"),
  entry(LAYER, "A"),
];
