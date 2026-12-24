import { beforeEach, expect, test, vi } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  enabledComponents,
  helmInstalledComponents,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { managedNamespaces } from "./gated-release.js";
import { reconcileConfigurations } from "./handover.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { ensureServiceNamespace } from "./service-namespace.js";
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

const namespace = "agent-runtime--nonprod";
const service = fakeComponent({
  name: "kore-agent-runtime",
  namespace,
  phase: "configuration",
  featureFlag: "agent-runtime-service",
});
const repository = {
  ...fakeRepository({
    imageInventory: "enforce",
    features: {
      "agent-runtime-service": true,
      "platform-shared-gateway": true,
    },
  }),
  catalog: { components: [service] },
} as unknown as Repository;

interface Field {
  value: string;
  owners: Set<string>;
}

let fields: Map<string, Field>;
let setBy: Map<string, Set<string>>;

function serverSideApply(manager: string, wanted: Record<string, string>) {
  for (const [label, value] of Object.entries(wanted)) {
    const held = fields.get(label);
    if (held && held.value !== value && !held.owners.has(manager)) {
      throw new Error(`Apply failed with a field conflict on ${label}`);
    }
  }
  for (const [label, held] of fields) {
    if (
      !(label in wanted) &&
      held.owners.delete(manager) &&
      !held.owners.size
    ) {
      fields.delete(label);
    }
  }
  for (const [label, value] of Object.entries(wanted)) {
    const owners = fields.get(label)?.owners ?? new Set<string>();
    fields.set(label, { value, owners: owners.add(manager) });
    setBy.set(label, (setBy.get(label) ?? new Set()).add(manager));
  }
}

const cluster: Runner = {
  async run(_command, args, options) {
    if (args.includes("apply")) {
      const manager = args
        .find((argument) => argument.startsWith("--field-manager="))!
        .split("=")[1]!;
      for (const document of parseAllDocuments(options!.input!)) {
        const { kind, metadata } = document.toJS() as {
          kind: string;
          metadata: { labels?: Record<string, string> };
        };
        if (kind === "Namespace") {
          serverSideApply(manager, metadata.labels ?? {});
        }
      }
    }
    const labels = Object.fromEntries(
      [...fields].map(([label, { value }]) => [label, value]),
    );
    const managedFields = [...fields.values()]
      .flatMap(({ owners }) => [...owners])
      .map((manager) => ({ manager }));
    const metadata = { name: namespace, labels, managedFields };
    return {
      stdout: JSON.stringify({ items: [{ metadata }] }),
      stderr: "",
      code: 0,
    };
  },
};

async function platformUp() {
  await ensureServiceNamespace(repository, cluster);
  await reconcileConfigurations(repository, cluster);
  await finishPlatformUp(repository, cluster);
}

beforeEach(() => {
  vi.resetAllMocks();
  fields = new Map();
  setBy = new Map();
  vi.mocked(helmInstalledComponents).mockReturnValue([service]);
  vi.mocked(enabledComponents).mockReturnValue([service]);
  vi.mocked(managedNamespaces).mockResolvedValue([namespace]);
});

test("two runs of platform up set each label of the service namespace from one place, with no field conflict", async () => {
  await platformUp();
  await platformUp();

  expect(
    Object.fromEntries(
      [...setBy].map(([label, managers]) => [label, [...managers]]),
    ),
  ).toEqual({
    "istio.io/dataplane-mode": ["kore-platform"],
    "pod-security.kubernetes.io/enforce": ["kore-platform"],
    "platform.kore.dev/shared-gateway": ["kore-platform"],
    "policy.sigstore.dev/include": ["kore-enrollment"],
  });
});
