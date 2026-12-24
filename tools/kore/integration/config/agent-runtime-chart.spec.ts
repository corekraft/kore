import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const serviceNamespace = "agent-runtime";

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  automountServiceAccountToken?: boolean;
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: { kind: string; name: string; namespace: string }[];
  spec?: {
    replicas?: number;
    strategy?: { type: string; rollingUpdate?: unknown };
    template?: { spec: PodSpec };
  };
}

interface Rule {
  apiGroups: string[];
  resources: string[];
  verbs: string[];
  resourceNames?: string[];
}

interface PodSpec {
  serviceAccountName: string;
  automountServiceAccountToken: boolean;
  containers: { env: { name: string; value?: string }[] }[];
}

async function render(...values: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(root, "apps/agent-runtime/charts/workload"),
    "--namespace",
    serviceNamespace,
    ...values.flatMap((value) => ["--set", value]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function ofKind(manifests: Manifest[], kind: string): Manifest[] {
  return manifests.filter((manifest) => manifest.kind === kind);
}

function only(manifests: Manifest[], kind: string): Manifest {
  const found = ofKind(manifests, kind);
  expect(found, `the chart renders exactly one ${kind}`).toHaveLength(1);
  return found[0]!;
}

test("the chart renders a Namespace named agent-sandboxes", async () => {
  expect(only(await render(), "Namespace").metadata.name).toBe(
    "agent-sandboxes",
  );
});

test("the Role grants create, get, list, patch and delete on pods in the namespace agent-sandboxes and nothing else", async () => {
  const manifests = await render();
  const role = only(manifests, "Role");
  expect(role.metadata.namespace).toBe("agent-sandboxes");
  expect(role.rules).toEqual([
    {
      apiGroups: [""],
      resources: ["pods"],
      verbs: ["create", "get", "list", "patch", "delete"],
    },
  ]);
  const binding = only(manifests, "RoleBinding");
  expect(binding.metadata.namespace).toBe("agent-sandboxes");
  expect(binding.roleRef).toMatchObject({
    kind: "Role",
    name: role.metadata.name,
  });
  expect(binding.subjects).toEqual([
    {
      kind: "ServiceAccount",
      name: only(manifests, "ServiceAccount").metadata.name,
      namespace: serviceNamespace,
    },
  ]);
  expect(ofKind(manifests, "ClusterRole")).toEqual([]);
  expect(ofKind(manifests, "ClusterRoleBinding")).toEqual([]);
});

test("no rule uses a wildcard and no rule names a Secret", async () => {
  const rules = (await render()).flatMap((manifest) => manifest.rules ?? []);
  expect(rules).not.toEqual([]);
  const words = rules.flatMap((rule) => [
    ...rule.apiGroups,
    ...rule.resources,
    ...rule.verbs,
    ...(rule.resourceNames ?? []),
  ]);
  expect(words.filter((word) => word.includes("*"))).toEqual([]);
  expect(words.filter((word) => /secret/i.test(word))).toEqual([]);
});

test("the Deployment runs 1 replica and sets AGENT_RUNTIME_API_ENABLED to false", async () => {
  const deployment = only(await render(), "Deployment");
  expect(deployment.spec?.replicas).toBe(1);
  expect(deployment.spec?.template?.spec.containers[0]?.env).toContainEqual({
    name: "AGENT_RUNTIME_API_ENABLED",
    value: "false",
  });
});

test("the chart value substrate.installTimeoutSeconds sets the time limit of the Claude Code install", async () => {
  const limit = async (...values: string[]) =>
    only(
      await render(...values),
      "Deployment",
    ).spec?.template?.spec.containers[0]?.env.find(
      ({ name }) => name === "AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS",
    )?.value;

  expect(await limit()).toBe("270");
  expect(await limit("substrate.installTimeoutSeconds=200")).toBe("200");
});

test("an update stops the old pod before the new pod starts", async () => {
  const deployment = only(await render(), "Deployment");
  expect(deployment.spec?.strategy).toEqual({ type: "Recreate" });
});

test("the ServiceAccount token is mounted into the service pod only", async () => {
  const manifests = await render();
  const account = only(manifests, "ServiceAccount");
  expect(account.automountServiceAccountToken).toBe(false);
  const pod = only(manifests, "Deployment").spec!.template!.spec;
  expect(pod.serviceAccountName).toBe(account.metadata.name);
  expect(pod.automountServiceAccountToken).toBe(true);
  expect(
    manifests.filter((manifest) => manifest.spec?.template !== undefined),
  ).toHaveLength(1);
});
