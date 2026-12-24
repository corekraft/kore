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
  metadata: {
    name: string;
    namespace?: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
  automountServiceAccountToken?: boolean;
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: { kind: string; name: string; namespace: string }[];
  data?: Record<string, string>;
  spec?: {
    replicas?: number;
    strategy?: { type: string; rollingUpdate?: unknown };
    template?: {
      metadata: { annotations?: Record<string, string> };
      spec: PodSpec;
    };
    accessModes?: string[];
    storageClassName?: string;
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
  securityContext?: { fsGroup?: number };
  containers: {
    env: { name: string; value?: string }[];
    volumeMounts: { name: string; mountPath: string }[];
  }[];
  volumes: {
    name: string;
    configMap?: { name: string };
    persistentVolumeClaim?: { claimName: string };
  }[];
}

async function template(...options: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(root, "apps/agent-runtime/charts/workload"),
    "--namespace",
    serviceNamespace,
    ...options,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function render(...values: string[]): Promise<Manifest[]> {
  return template(...values.flatMap((value) => ["--set-json", value]));
}

async function renderFile(valuesFile: string): Promise<Manifest[]> {
  return template("-f", join(await findRoot(), valuesFile));
}

function ofKind(manifests: Manifest[], kind: string): Manifest[] {
  return manifests.filter((manifest) => manifest.kind === kind);
}

function only(manifests: Manifest[], kind: string): Manifest {
  const found = ofKind(manifests, kind);
  expect(found, `the chart renders exactly one ${kind}`).toHaveLength(1);
  return found[0]!;
}

test("the chart grants no right on pods or Secrets", async () => {
  const rules = (await render()).flatMap((manifest) => manifest.rules ?? []);
  const resources = rules.flatMap((rule) => rule.resources);
  expect(resources.filter((name) => /pods|secrets|\*/i.test(name))).toEqual([]);
});

test("the chart renders no Namespace and binds no role", async () => {
  const manifests = await render();
  const kinds = [
    "Namespace",
    "Role",
    "RoleBinding",
    "ClusterRole",
    "ClusterRoleBinding",
  ];
  expect(kinds.flatMap((kind) => ofKind(manifests, kind))).toEqual([]);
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

test("the records of the agent sandboxes are on a retained volume that the service can write", async () => {
  const manifests = await render();
  const claim = only(manifests, "PersistentVolumeClaim");
  expect(claim.metadata.labels).toMatchObject({
    "platform.kore.dev/retention": "Retain",
  });
  expect(claim.spec).toMatchObject({
    accessModes: ["ReadWriteOnce"],
    storageClassName: "kore-retained",
  });
  const pod = only(manifests, "Deployment").spec!.template!.spec;
  const volume = pod.volumes.find(
    (entry) => entry.persistentVolumeClaim?.claimName === claim.metadata.name,
  );
  const mount = pod.containers[0]!.volumeMounts.find(
    (entry) => entry.name === volume?.name,
  );
  expect(pod.containers[0]!.env).toContainEqual({
    name: "AGENTRUNTIME_SUBSTRATE_RECORDS",
    value: mount?.mountPath,
  });
  expect(pod.securityContext?.fsGroup).toBe(1000);
});

test("a removal of the release keeps the claim of the records", async () => {
  const claim = only(await render(), "PersistentVolumeClaim");
  expect(claim.metadata.annotations).toEqual({
    "helm.sh/resource-policy": "keep",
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

function servicePod(manifests: Manifest[]) {
  return only(manifests, "Deployment").spec!.template!.spec;
}

test("the App key and the person values are read-only mounts that the pod can start without", async () => {
  const pod = servicePod(await render());
  expect(pod.volumes).toContainEqual({
    name: "github-app",
    secret: { secretName: "agent-runtime-github-app", optional: true },
  });
  expect(pod.volumes).toContainEqual({
    name: "person",
    configMap: { name: "agent-runtime-person", optional: true },
  });
  expect(pod.containers[0]!.volumeMounts).toEqual(
    expect.arrayContaining([
      {
        name: "github-app",
        mountPath: "/var/run/secrets/agent-runtime-github-app",
        readOnly: true,
      },
      {
        name: "person",
        mountPath: "/etc/agent-runtime/person",
        readOnly: true,
      },
    ]),
  );
});

test("the App id and the installation id come from a ConfigMap that the pod can start without", async () => {
  const environment = servicePod(await render()).containers[0]!.env;
  for (const [name, key] of [
    ["AGENTRUNTIME_GITHUB_APPID", "app-id"],
    ["AGENTRUNTIME_GITHUB_INSTALLATIONID", "installation-id"],
  ]) {
    expect(environment).toContainEqual({
      name,
      valueFrom: {
        configMapKeyRef: {
          name: "agent-runtime-github-app",
          key,
          optional: true,
        },
      },
    });
  }
  expect(environment.map((entry) => entry.name)).not.toContain(
    "AGENTRUNTIME_GITHUB_OWNERLOGIN",
  );
});

test("nonprod names the holding repository and the client of the person, and no other environment does", async () => {
  const names = [
    "AGENTRUNTIME_GITHUB_HOLDINGREPOSITORY",
    "AGENTRUNTIME_PERSON_CLIENTID",
  ];
  const plain = servicePod(await render()).containers[0]!.env;
  expect(
    plain.filter((entry) => names.includes(entry.name)),
  ).toEqual([]);
  const nonprod = servicePod(
    await renderFile("infra/environments/nonprod/values/agent-runtime.yaml"),
  ).containers[0]!.env;
  expect(nonprod).toEqual(
    expect.arrayContaining([
      { name: names[0], value: "corekraft/agent-runtime-holding" },
      { name: names[1], value: "kore-terminal" },
    ]),
  );
});
