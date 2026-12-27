import { REFUSAL } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import { add, del, file } from "./tooling.fixtures.js";

export const ROOT = "/repo";
export const REPO = "corekraft/kore";
export const MERGE = "merge0000";
export const APP = "undercurrent";
export const FLAG = "undercurrent.cockpit-product-card";
export const OTHER = "undercurrent.cockpit-ledger";
export const C1 = "commit1111";
export const C2 = "commit2222";
export const LOCAL_OVERLAY = `${MERGE}:infra/environments/local/environment.yaml`;

export type Tree = Record<string, string>;
export type Scenario = () => [Tree, ChangedFile[]];

const nonprodFlagPath = `infra/environments/nonprod/flags/${APP}.json`;
export const prodFlagPath = `infra/environments/prod/flags/${APP}.json`;
const prodOverlayKey = `${MERGE}:infra/environments/prod/environment.yaml`;
const nonprodReleaseKey = `${MERGE}:infra/environments/nonprod/services/${APP}.release.json`;

const overlay = (features: Record<string, unknown>, production = false) =>
  JSON.stringify({ production, features });

const release = (commit: string) => JSON.stringify({ spec: { commit } });

const appFlags = (flags: Record<string, boolean>) => JSON.stringify({ flags });

const declares = (names: Record<string, boolean>) =>
  JSON.stringify({
    flags: Object.entries(names).map(([name, value]) => ({
      name,
      default: value,
    })),
  });

export function baseTree(): Tree {
  return {
    [LOCAL_OVERLAY]: overlay({ "judge-app-flag-refusals": true }),
    [`${MERGE}:infra/environments/nonprod/environment.yaml`]: overlay({}),
    [prodOverlayKey]: overlay({}, true),
    [nonprodReleaseKey]: release(C1),
    [`${MERGE}:infra/environments/prod/services/${APP}.release.json`]:
      release(C2),
    [`${C1}:apps/${APP}/flags.yaml`]: declares({ [FLAG]: false }),
    [`${C2}:apps/${APP}/flags.yaml`]: declares({ [FLAG]: false }),
    [`${MERGE}:${nonprodFlagPath}`]: appFlags({ [FLAG]: false }),
  };
}

export function withTree(overrides: Tree, drop: string[] = []): Tree {
  const tree: Tree = { ...baseTree(), ...overrides };
  for (const key of drop) {
    delete tree[key];
  }
  return tree;
}

export const withProdOverlay = (features: Record<string, unknown>): Tree => ({
  [prodOverlayKey]: overlay(features, true),
});

export const withDeclares = (
  commit: string,
  names: Record<string, boolean>,
): Tree => ({ [`${commit}:apps/${APP}/flags.yaml`]: declares(names) });

export function apiOf(tree: Tree): Api {
  return async (args) => {
    const endpoint = args.find((a) => a.startsWith("repos/")) ?? "";
    if (endpoint.includes("/compare/")) {
      return `${MERGE}\n`;
    }
    const match = /^repos\/.+?\/contents\/([^?]*)\?ref=(.*)$/.exec(endpoint);
    if (match === null) {
      throw new Error(`the fake api has no endpoint for ${endpoint}`);
    }
    const [, path = "", ref = ""] = match;
    if (args.includes("Accept: application/vnd.github.raw")) {
      const text = tree[`${ref}:${path}`];
      if (text === undefined) {
        throw new Error(`HTTP 404 Not Found: ${path} at ${ref}`);
      }
      return text;
    }
    const jq = args[args.indexOf("--jq") + 1] ?? "";
    return listingOf(tree, path, ref, jq);
  };
}

function listingOf(tree: Tree, dir: string, ref: string, jq: string): string {
  const prefix = `${ref}:${dir}/`;
  const names = new Map<string, boolean>();
  for (const key of Object.keys(tree)) {
    if (key.startsWith(prefix)) {
      const [name = "", ...rest] = key.slice(prefix.length).split("/");
      names.set(name, names.get(name) === true || rest.length > 0);
    }
  }
  const entries = [...names].map(([name, isDir]) => ({
    name,
    type: isDir ? "dir" : "file",
    path: `${dir}/${name}`,
  }));
  const picked = entries.filter((entry) => {
    if (jq.includes('.name == "flags"')) {
      return entry.type === "dir" && entry.name === "flags";
    }
    if (jq.includes('.name == "environment.yaml"')) {
      return entry.type === "file" && entry.name === "environment.yaml";
    }
    if (jq.includes('endswith(".json")')) {
      return entry.type === "file" && entry.name.endsWith(".json");
    }
    return entry.type === "dir";
  });
  return picked
    .map((entry) => (jq.trimEnd().endsWith(".name") ? entry.name : entry.path))
    .join("\n");
}

export const nonprodTurnOn = (): ChangedFile =>
  file(nonprodFlagPath, [
    [
      del(JSON.stringify({ flags: { [FLAG]: false } })),
      add(JSON.stringify({ flags: { [FLAG]: true } })),
    ],
  ]);

export const prodTurnOn = (): ChangedFile =>
  file(prodFlagPath, [
    [
      del(JSON.stringify({ flags: { [FLAG]: false } })),
      add(JSON.stringify({ flags: { [FLAG]: true } })),
    ],
  ]);

export const auditItem = (form: string): string =>
  `judge-app-flag-refusals/${form.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

export const NONPROD_FORMS: [string, Scenario, string][] = [
  [
    "undeclared",
    () => [withTree(withDeclares(C1, { [OTHER]: false })), [nonprodTurnOn()]],
    REFUSAL.undeclared(APP),
  ],
  [
    "declaredUnreadable",
    () => [withTree({}, [nonprodReleaseKey]), [nonprodTurnOn()]],
    REFUSAL.declaredUnreadable,
  ],
  [
    "prodUnreadable",
    () => [withTree(withProdOverlay({ [FLAG]: "maybe" })), [nonprodTurnOn()]],
    REFUSAL.prodUnreadable,
  ],
  [
    "prodOverlayUnreadable",
    () => [withTree({ [prodOverlayKey]: "not json" }), [nonprodTurnOn()]],
    REFUSAL.prodOverlayUnreadable,
  ],
  [
    "prodOn",
    () => [withTree(withProdOverlay({ [FLAG]: true })), [nonprodTurnOn()]],
    REFUSAL.prodOn,
  ],
  [
    "noFalseDefault",
    () => [
      withTree({
        ...withDeclares(C1, { [FLAG]: true }),
        ...withDeclares(C2, {}),
      }),
      [nonprodTurnOn()],
    ],
    REFUSAL.noFalseDefault(APP),
  ],
  [
    "diffHoldsMore",
    () => [withTree({}), [{ ...nonprodTurnOn(), previousPath: prodFlagPath }]],
    REFUSAL.diffHoldsMore,
  ],
];
