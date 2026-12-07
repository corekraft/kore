import { describe, expect, it, vi } from "vitest";
import type { IdentityContext, IdentityEntry } from "./identity-check.js";
import { exitedWithFailure } from "./identity-helm.js";
import {
  featureSetArgs,
  identicalModuloBaseNoise,
} from "./identity-values-render.js";
import { CATALOG_PATH, valuesMoveScope } from "./identity-values-scope.js";
import {
  IdentityValuesSplit,
  type ValuesChartRender,
} from "./identity-values.js";

const rules = {
  catalogPath: CATALOG_PATH,
  scope: valuesMoveScope,
  featureSetArgs,
  identicalModuloBaseNoise,
};

const BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const ZERO = "0".repeat(40);
const ROOT = "infra/observability/config/";
const ALERTS = `${ROOT}values-alerts.yaml`;
const TEMPLATE = `${ROOT}templates/platform-alert-rules.yaml`;
const SPEC = "tools/kore/integration/config/vps-disk-alert-rules.spec.ts";
const FLAG = "features.prometheus-disk-alerts=true";
const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";

type Tree = Record<string, string>;

interface Fixture {
  base: Tree;
  head: Tree;
  failHead?: boolean;
}

interface Call {
  commit: string;
  layers: readonly string[];
  sets: readonly string[];
}

const observability = {
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
  timeout: "2m",
};

const catalogWith = (component: object): string =>
  JSON.stringify({ components: [component] });

const environment = (features: Record<string, boolean>): string =>
  JSON.stringify({ features, componentValues: {} });

const overlays: Tree = {
  [LOCAL]: environment({ "prometheus-disk-alerts": false }),
  [VPS]: environment({ "acme-dns01": true, "prometheus-disk-alerts": false }),
};

const ALERTS_TEXT =
  "disk.volumeFillPercent=85\ndisk.nodeFilesystemCriticalPercent=90";

const baseTree = (): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith(observability),
  [`${ROOT}values.yaml`]: [
    "tracing.samplingPercentage=10",
    "disk.volumeFillPercent=85",
    "disk.nodeFilesystemCriticalPercent=90",
  ].join("\n"),
});

const headTree = (alerts: string | null = ALERTS_TEXT): Tree => ({
  ...overlays,
  [CATALOG_PATH]: catalogWith({ ...observability, values: [ALERTS] }),
  [`${ROOT}values.yaml`]: "tracing.samplingPercentage=10",
  ...(alerts === null ? {} : { [ALERTS]: alerts }),
});

const pairs = (text: string): [string, string][] =>
  text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.split("=") as [string, string]);

function renderOutput(
  read: (path: string) => string,
  root: string,
  layers: readonly string[],
  sets: readonly string[],
  noise: string,
): string {
  const merged = new Map<string, string>();
  for (const file of [
    `${root}values.yaml`,
    ...layers.map((layer) => `${root}${layer}`),
  ]) {
    for (const [key, value] of pairs(read(file))) {
      merged.set(key, value);
    }
  }
  const flagOn = sets.includes(FLAG);
  const lines = [...merged]
    .filter(([key]) => flagOn || !key.startsWith("disk."))
    .map(([key, value]) => `${key}=${value}`)
    .sort();
  return [...lines, noise].join("\n");
}

function readOf(tree: Tree) {
  return (path: string): string => {
    const text = tree[path];
    if (text === undefined) {
      throw Object.assign(new Error(`fatal: path '${path}' does not exist`), {
        exitStatus: 128,
      });
    }
    return text;
  };
}

function fixtureContext(fixture: Fixture): IdentityContext {
  return {
    base: BASE,
    head: HEAD,
    readBlob: (id) => {
      const [commit = "", ...path] = id.split(":");
      const tree = commit === BASE ? fixture.base : fixture.head;
      return readOf(tree)(path.join(":"));
    },
  };
}

function fakeRender(fixture: Fixture) {
  const calls: Call[] = [];
  let baseRuns = 0;
  const render: ValuesChartRender = {
    renderLayers: vi.fn((commit, root, layers, sets, readBlob) => {
      calls.push({ commit, layers, sets });
      if (commit === HEAD && fixture.failHead) {
        throw Object.assign(new Error("helm template failed (exit 1)"), {
          exitStatus: 1,
        });
      }
      const read = (path: string) => readBlob(`${commit}:${path}`);
      const noise = commit === BASE ? `noise=${(baseRuns += 1)}` : "noise=head";
      return renderOutput(read, root, layers, sets, noise);
    }),
    templateFlags: vi.fn(() => ["prometheus-disk-alerts"]),
  };
  return { render, calls };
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

function prover(fixture: Fixture) {
  const { render, calls } = fakeRender(fixture);
  const readFile = (commit: string, path: string) =>
    readOf(commit === BASE ? fixture.base : fixture.head)(path);
  const split = new IdentityValuesSplit(
    render,
    readFile,
    rules,
    exitedWithFailure,
  );
  return { split, calls, context: fixtureContext(fixture) };
}

describe("IdentityValuesSplit proves a values-file move identical when the renders match", () => {
  it("proves the catalog, the chart's values and the new values file, and claims no other entry", () => {
    const { split, context } = prover({ base: baseTree(), head: headTree() });
    const proven = split.proven([...move, entry(SPEC, "M")], context);
    expect([...proven].sort()).toEqual(
      [ALERTS, CATALOG_PATH, `${ROOT}values.yaml`].sort(),
    );
  });

  it("does not claim a template of the chart, since only the catalog and values entries are in scope", () => {
    const { split, context } = prover({ base: baseTree(), head: headTree() });
    const proven = split.proven([...move, entry(TEMPLATE, "M")], context);
    expect(proven.has(TEMPLATE)).toBe(false);
    expect(proven.has(ALERTS)).toBe(true);
  });

  it("ignores the one line that differs between two base renders, and keeps a head change elsewhere different", () => {
    const { split, context } = prover({ base: baseTree(), head: headTree() });
    expect(split.proven(move, context).size).toBe(3);
    const drifted = prover({
      base: baseTree(),
      head: {
        ...headTree(),
        [`${ROOT}values.yaml`]: "tracing.samplingPercentage=20",
      },
    });
    expect(drifted.split.proven(move, drifted.context).size).toBe(0);
  });
});

describe("IdentityValuesSplit fails closed on a threshold that shows only with the flag on", () => {
  it("is different when a disk threshold is lost and shows only with prometheus-disk-alerts on", () => {
    const lost = headTree("disk.nodeFilesystemCriticalPercent=90");
    const { split, context, calls } = prover({ base: baseTree(), head: lost });
    expect(split.proven(move, context).size).toBe(0);
    expect(calls.some((call) => call.sets.includes(FLAG))).toBe(true);
  });

  it("is different when a disk threshold is changed and shows only with prometheus-disk-alerts on", () => {
    const changed = headTree(
      "disk.volumeFillPercent=70\ndisk.nodeFilesystemCriticalPercent=90",
    );
    const { split, context } = prover({ base: baseTree(), head: changed });
    expect(split.proven(move, context).size).toBe(0);
  });
});

describe("IdentityValuesSplit fails closed on a catalog or render it cannot prove", () => {
  it("is different when the catalog changes another key besides the values list", () => {
    const head = headTree();
    head[CATALOG_PATH] = catalogWith({
      ...observability,
      values: [ALERTS],
      timeout: "9m",
    });
    const { split, context } = prover({ base: baseTree(), head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different, and not an error, when the head render fails", () => {
    const { split, context } = prover({
      base: baseTree(),
      head: headTree(),
      failHead: true,
    });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different, and not an error, when a values file the catalog lists cannot be read", () => {
    const { split, context } = prover({
      base: baseTree(),
      head: headTree(null),
    });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different, and not an error, when the head catalog cannot be read", () => {
    const head = headTree();
    delete head[CATALOG_PATH];
    const { split, context } = prover({ base: baseTree(), head });
    expect([...split.proven(move, context)]).toEqual([]);
  });

  it("is different when an overlay names a values file outside the chart it renders", () => {
    const head = headTree();
    head[VPS] = JSON.stringify({
      features: { "acme-dns01": true, "prometheus-disk-alerts": false },
      componentValues: {
        "kore-observability-config": ["infra/environments/vps/values/x.yaml"],
      },
    });
    head["infra/environments/vps/values/x.yaml"] = "disk.volumeFillPercent=1";
    const { split, context } = prover({ base: baseTree(), head });
    expect([...split.proven(move, context)]).toEqual([]);
  });
});

describe("IdentityValuesSplit renders the way kore does, for each overlay and each gating flag", () => {
  it("renders with the overlay's flags and with each gating flag on, for local and vps", () => {
    const { split, context, calls } = prover({
      base: baseTree(),
      head: headTree(),
    });
    split.proven(move, context);
    const headSets = calls
      .filter((call) => call.commit === HEAD)
      .map((call) => call.sets);
    expect(headSets).toContainEqual([
      "--set",
      "features.acme-dns01=true",
      "--set",
      "features.prometheus-disk-alerts=false",
    ]);
    expect(headSets).toContainEqual([
      "--set",
      "features.acme-dns01=true",
      "--set",
      "features.prometheus-disk-alerts=true",
    ]);
  });

  it("passes each commit's catalog layers relative to the chart root", () => {
    const { split, context, calls } = prover({
      base: baseTree(),
      head: headTree(),
    });
    split.proven(move, context);
    const at = (commit: string) =>
      calls.filter((call) => call.commit === commit).map((call) => call.layers);
    expect(at(BASE).every((layers) => layers.length === 0)).toBe(true);
    expect(at(HEAD).every((layers) => layers.length === 1)).toBe(true);
    expect(at(HEAD)[0]).toEqual(["values-alerts.yaml"]);
  });
});
