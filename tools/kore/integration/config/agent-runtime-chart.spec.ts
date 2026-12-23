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
  data?: Record<string, string>;
  spec?: {
    replicas?: number;
    template?: {
      metadata: { annotations?: Record<string, string> };
      spec: PodSpec;
    };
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
  containers: {
    env: { name: string; value?: string }[];
    volumeMounts: { name: string; mountPath: string }[];
  }[];
  volumes: { name: string; configMap?: { name: string } }[];
}

async function render(...values: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(root, "apps/agent-runtime/charts/workload"),
    "--namespace",
    serviceNamespace,
    ...values.flatMap((value) => ["--set-json", value]),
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

function environmentOf(manifests: Manifest[]): Record<string, string> {
  const pod = only(manifests, "Deployment").spec!.template!.spec;
  return Object.fromEntries(
    pod.containers[0]!.env.map((entry) => [entry.name, entry.value ?? ""]),
  );
}

function flagChecksum(manifests: Manifest[]): string | undefined {
  return only(manifests, "Deployment").spec!.template!.metadata.annotations?.[
    "checksum/flags"
  ];
}

test("with no flags declared, the pod gets no flag file", async () => {
  const manifests = await render();
  expect(ofKind(manifests, "ConfigMap")).toEqual([]);
  expect(environmentOf(manifests)).not.toHaveProperty(
    "AGENTRUNTIME_FLAGSFILE",
  );
});

test("declared flags reach the pod as the file that the service reads at its start", async () => {
  const manifests = await render('flags={"agent-runtime.substrate":true}');
  const config = only(manifests, "ConfigMap");
  expect(JSON.parse(config.data!["flags.json"]!)).toEqual({
    flags: { "agent-runtime.substrate": true },
  });
  const pod = only(manifests, "Deployment").spec!.template!.spec;
  const volume = pod.volumes.find(
    (entry) => entry.configMap?.name === config.metadata.name,
  );
  const mount = pod.containers[0]!.volumeMounts.find(
    (entry) => entry.name === volume?.name,
  );
  expect(environmentOf(manifests).AGENTRUNTIME_FLAGSFILE).toBe(
    `${mount?.mountPath}/flags.json`,
  );
});

test("a changed flag changes the pod template, so the pod starts again", async () => {
  const off = await render('flags={"agent-runtime.substrate":false}');
  const on = await render('flags={"agent-runtime.substrate":true}');
  expect(flagChecksum(off)).toMatch(/^[0-9a-f]{64}$/);
  expect(flagChecksum(on)).not.toBe(flagChecksum(off));
});

test("the addresses of the caller token check reach the pod only when the environment states them", async () => {
  expect(Object.keys(environmentOf(await render()))).not.toContainEqual(
    expect.stringContaining("CALLERTOKENS"),
  );
  const environment = environmentOf(
    await render(
      'callerTokens={"issuer":"https://id.example/realms/platform","jwkSetUri":"http://keys.example/certs"}',
    ),
  );
  expect(environment.AGENTRUNTIME_CALLERTOKENS_ISSUER).toBe(
    "https://id.example/realms/platform",
  );
  expect(environment.AGENTRUNTIME_CALLERTOKENS_JWKSETURI).toBe(
    "http://keys.example/certs",
  );
});
