import { beforeEach, expect, test, vi } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { ExemptionCheck } from "./exemption-check.js";
import type { ExemptionSource, ListedExemption } from "./exemption-check.js";
import { FileExemptionSource } from "./exemption-source.js";

vi.mock("node:fs/promises", () => ({ readdir: vi.fn(), readFile: vi.fn() }));

const CLASSIFICATION_PATH = "/r/docs/decisions/classification.yaml";
const POLICY_ADR = "/r/docs/domains/policy/decisions/0066-policy.md";
const MESH_ADR = "/r/docs/domains/mesh-security/decisions/0025-mesh.md";

const files = new Map<string, string>();
const folders = new Map<string, string[]>();

function dirents(names: string[]) {
  return names.map((name) => ({ name, isDirectory: () => true }));
}

beforeEach(() => {
  files.clear();
  folders.clear();
  files.set(
    "/r/infra/policies/gatekeeper/constraints/kore-container-security.yaml",
    [
      "kind: KoreContainerSecurity",
      "metadata: { name: kore-container-security }",
      "spec:",
      "  parameters:",
      "    exemptNamespaces: [cert-manager, kube-system, monitoring]",
      "",
    ].join("\n"),
  );
  files.set(
    "/r/infra/catalog/gatekeeper-exemptions.yaml",
    JSON.stringify({
      exemptions: [
        listed("cert-manager", 66),
        listed("kube-system", 66),
        listed("monitoring", 25),
      ],
    }),
  );
  files.set(
    "/r/infra/charts/image-policy/values.yaml",
    "staticPassNamespaces: []\n",
  );
  files.set(
    "/r/infra/charts/admission-gate/templates/rbac.yaml",
    "rules: []\n",
  );
  files.set(
    CLASSIFICATION_PATH,
    '{ "0025": { "home": "mesh-security", "why": "Mesh." }, "0066": { "home": "policy", "why": "Policy." } }',
  );
  files.set(MESH_ADR, "status: accepted\n");
  files.set(POLICY_ADR, "status: accepted\n");
  folders.set("/r/apps", ["kore-app"]);
  folders.set("/r/infra/policies/gatekeeper/constraints", [
    "kore-container-security.yaml",
  ]);
  folders.set("/r/docs/domains", ["mesh-security", "policy"]);
  folders.set("/r/docs/domains/mesh-security/decisions", ["0025-mesh.md"]);
  folders.set("/r/docs/domains/policy/decisions", ["0066-policy.md"]);

  vi.mocked(readFile).mockReset();
  vi.mocked(readdir).mockReset();
  vi.mocked(readFile).mockImplementation(async (path) => {
    const text = files.get(path as string);
    if (text === undefined) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return text;
  });
  vi.mocked(readdir).mockImplementation((async (
    path: string,
    options?: { withFileTypes?: boolean },
  ) => {
    const names = folders.get(path);
    if (names === undefined) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return options?.withFileTypes ? dirents(names) : names;
  }) as never);
});

function listed(namespace: string, adr: number): ListedExemption {
  return {
    kind: "KoreContainerSecurity",
    name: "kore-container-security",
    namespace,
    component: "cluster-provided",
    adr,
    reason: "upstream chart",
  };
}

async function load(): Promise<string[]> {
  return new ExemptionCheck(new FileExemptionSource("/r")).findings([]);
}

function readsOf(path: string): number {
  return vi.mocked(readFile).mock.calls.filter(([p]) => p === path).length;
}

function listsOf(path: string): number {
  return vi.mocked(readdir).mock.calls.filter(([p]) => p === path).length;
}

function sourceWith(overrides: Partial<ExemptionSource>): ExemptionSource {
  return {
    constraints: async () => [
      {
        kind: "KoreContainerSecurity",
        name: "kore-container-security",
        exemptNamespaces: ["cert-manager", "kube-system", "monitoring"],
      },
    ],
    listed: async () => [
      listed("cert-manager", 66),
      listed("kube-system", 66),
      listed("monitoring", 25),
    ],
    adrStatus: async () => "accepted",
    applicationNamespaces: async () => [],
    staticPassNamespaces: async () => [],
    gateWriters: async () => [],
    ...overrides,
  };
}

test("one load reads the classification file once and lists each decision folder once", async () => {
  expect(await load()).toEqual([]);
  expect(readsOf(CLASSIFICATION_PATH)).toBe(1);
  expect(listsOf("/r/docs/domains")).toBe(1);
  expect(listsOf("/r/docs/domains/policy/decisions")).toBe(1);
  expect(listsOf("/r/docs/domains/mesh-security/decisions")).toBe(1);
});

test("one load evaluates each unique ADR record once, however many exemptions cite it", async () => {
  expect(await load()).toEqual([]);
  expect(readsOf(POLICY_ADR)).toBe(1);
  expect(readsOf(MESH_ADR)).toBe(1);
});

test("a missing ADR cited by two exemptions reports each exemption, in listed order", async () => {
  const source = sourceWith({
    adrStatus: async (adr) => (adr === 66 ? undefined : "accepted"),
  });
  expect(await new ExemptionCheck(source).findings([])).toEqual([
    "exemption: kore-container-security namespace cert-manager cites ADR 0066, which is missing; cite an accepted ADR or remove the exemption",
    "exemption: kore-container-security namespace kube-system cites ADR 0066, which is missing; cite an accepted ADR or remove the exemption",
  ]);
});

test("a second load reads a record that changed after the first load", async () => {
  expect(await load()).toEqual([]);
  files.set(MESH_ADR, "status: proposed\n");
  expect(await load()).toEqual([
    "exemption: kore-container-security namespace monitoring cites ADR 0025, which is proposed; cite an accepted ADR or remove the exemption",
  ]);
  expect(readsOf(CLASSIFICATION_PATH)).toBe(2);
});
