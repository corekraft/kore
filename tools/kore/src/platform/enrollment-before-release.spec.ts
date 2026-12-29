import { beforeEach, expect, test, vi } from "vitest";
import {
  enabledComponents,
  helmInstalledComponents,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { managedNamespaces } from "./gated-release.js";
import { reconcileConfigurations } from "./handover.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { reconcileConfiguration } from "./reconcile.js";
import { finishPlatformUp } from "./up-finish.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  enabledComponents: vi.fn(),
  helmInstalledComponents: vi.fn(),
}));
vi.mock("./reconcile.js");
vi.mock("./gated-release.js");
vi.mock("./bootstrap.js");
vi.mock("./platform-state.js");

const inclusion = "policy.sigstore.dev/include";
const namespace = "agent-runtime--nonprod";
const service = fakeComponent({
  name: "kore-agent-runtime",
  namespace,
  phase: "configuration",
  featureFlag: "agent-runtime-service",
});

function environment(
  overrides: Record<string, unknown> = {},
  on = true,
): Repository {
  return fakeRepository({
    imageInventory: "enforce",
    features: { "agent-runtime-service": on },
    ...overrides,
  });
}

interface Namespace {
  labels: Record<string, string>;
  owned: Record<string, string[]>;
}

let events: string[];
let namespaces: Map<string, Namespace>;

const cluster: Runner = {
  async run(_command, args, options) {
    const items = [...namespaces].map(([name, { labels, owned }]) => ({
      metadata: {
        name,
        labels,
        managedFields: Object.keys(owned).map((manager) => ({ manager })),
      },
    }));
    if (args.includes("apply")) {
      const input = options?.input ?? "";
      const name = /name: (\S+)/.exec(input)![1]!;
      const manager = args
        .find((argument) => argument.startsWith("--field-manager="))!
        .split("=")[1]!;
      const label = /\n {4}(\S+): "([^"]*)"/.exec(input);
      const applied = namespaces.get(name) ?? { labels: {}, owned: {} };
      for (const key of applied.owned[manager] ?? []) {
        delete applied.labels[key];
      }
      applied.owned[manager] = label ? [label[1]!] : [];
      if (label) {
        applied.labels[label[1]!] = label[2]!;
      }
      namespaces.set(name, applied);
      events.push(`apply:${name}`);
    }
    return { stdout: JSON.stringify({ items }), stderr: "", code: 0 };
  },
};

function install(repository: Repository, component: Component = service) {
  vi.mocked(helmInstalledComponents).mockReturnValue([component]);
  return reconcileConfigurations(repository, cluster);
}

beforeEach(() => {
  vi.resetAllMocks();
  events = [];
  namespaces = new Map();
  vi.mocked(reconcileConfiguration).mockImplementation(async (_r, _n, c) => {
    events.push(`helm:${c.name}`);
  });
  vi.mocked(enabledComponents).mockReturnValue([service]);
  vi.mocked(managedNamespaces).mockResolvedValue([namespace]);
});

test("platform up enrolls the namespace of agent-runtime before its release", async () => {
  await install(environment());

  expect(events).toEqual([`apply:${namespace}`, "helm:kore-agent-runtime"]);
  expect(namespaces.get(namespace)).toEqual({
    labels: { [inclusion]: "true" },
    owned: { "kore-enrollment": [inclusion] },
  });
});

test.each([
  ["while the flag of agent-runtime is off", environment({}, false)],
  [
    "when the environment exempts that namespace",
    environment({ enrollmentExemptions: { [namespace]: "not signed" } }),
  ],
  [
    "when the environment does not enforce the image inventory",
    environment({ imageInventory: "audit" }),
  ],
])("platform up enrolls no namespace early %s", async (_when, repository) => {
  await install(repository);

  expect(events).toEqual(["helm:kore-agent-runtime"]);
});

test("platform up enrolls no namespace early for another release", async () => {
  await install(
    environment(),
    fakeComponent({ name: "policy", phase: "configuration" }),
  );

  expect(events).toEqual(["helm:policy"]);
});

test("a namespace that is enrolled already stays enrolled", async () => {
  namespaces.set(namespace, {
    labels: { [inclusion]: "true" },
    owned: { "kore-enrollment": [inclusion] },
  });

  await install(environment());

  expect(namespaces.get(namespace)?.labels).toEqual({ [inclusion]: "true" });
});

test("the namespace of agent-runtime stays enrolled when platform up finishes", async () => {
  const repository = environment();
  await install(repository);

  await finishPlatformUp(repository, cluster);

  expect(namespaces.get(namespace)?.labels).toEqual({ [inclusion]: "true" });
  expect(events.filter((event) => event.startsWith("apply:"))).toHaveLength(1);
});
