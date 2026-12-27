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
    image?: string;
    startupProbe?: unknown;
    livenessProbe?: unknown;
    env: { name: string; value?: string }[];
    volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
  }[];
  volumes: {
    name: string;
    configMap?: { name: string; optional?: boolean };
    persistentVolumeClaim?: { claimName: string };
  }[];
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

test("the startupProbe value adds a startup probe on the liveness path, and the liveness probe does not change", async () => {
  const app = only(
    await render('startupProbe={"periodSeconds":5,"failureThreshold":36}'),
    "Deployment",
  ).spec!.template!.spec.containers[0]!;
  const httpGet = { path: "/actuator/health/liveness", port: "http" };
  expect(app.startupProbe).toEqual({
    httpGet,
    periodSeconds: 5,
    failureThreshold: 36,
  });
  expect(app.livenessProbe).toEqual({
    httpGet,
    initialDelaySeconds: 10,
    periodSeconds: 10,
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

test("the pod mounts the ConfigMap of the person read only and optional, at the directory the service reads", async () => {
  const pod = only(await render(), "Deployment").spec!.template!.spec;
  const volume = pod.volumes.find(
    (entry) => entry.configMap?.name === "agent-runtime-person",
  );
  expect(volume?.configMap).toEqual({
    name: "agent-runtime-person",
    optional: true,
  });
  const mount = pod.containers[0]!.volumeMounts.find(
    (entry) => entry.name === volume?.name,
  );
  expect(mount).toEqual({
    name: volume?.name,
    mountPath: "/etc/agent-runtime/person",
    readOnly: true,
  });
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
  expect(environmentOf(manifests)).not.toHaveProperty("AGENTRUNTIME_FLAGSFILE");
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

test("the chart reads the caller issuer that kore hands over, and builds no realm URL of its own", async () => {
  const environment = environmentOf(
    await render('callerTokens={"jwkSetUri":"http://keys.example/certs"}'),
  );
  expect(Object.keys(environment)).not.toContainEqual(
    expect.stringContaining("CALLERTOKENS_ISSUER"),
  );
});

test("the caller issuer reaches the pod only together with its key set", async () => {
  const environment = environmentOf(
    await render(
      'callerTokens={"issuer":"https://id.example/realms/platform"}',
    ),
  );
  expect(Object.keys(environment)).not.toContainEqual(
    expect.stringContaining("CALLERTOKENS"),
  );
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

const serviceDigest = `sha256:${"c".repeat(64)}`;
const serviceImage = `ghcr.io/corekraft/agent-runtime/service@${serviceDigest}`;

function imageOf(manifests: Manifest[]): string | undefined {
  return only(manifests, "Deployment").spec?.template?.spec.containers[0]?.image;
}

test("service.image gives the container image as that one reference, name and digest", async () => {
  expect(imageOf(await render(`service={"image":"${serviceImage}"}`))).toBe(serviceImage);
});

test("service.image without a pinned digest fails, and the error names the value", async () => {
  await expect(
    render('service={"image":"ghcr.io/corekraft/agent-runtime/service:0.1.0"}'),
  ).rejects.toThrow("service.image");
});

test("service.image with a digest that is not 64 hex characters fails, and the error names the value", async () => {
  await expect(
    render('service={"image":"ghcr.io/corekraft/agent-runtime/service@sha256:abc"}'),
  ).rejects.toThrow("service.image");
});

test("service.image set together with image.digest fails, because one value gives the digest", async () => {
  await expect(
    render(`service={"image":"${serviceImage}"}`, `image.digest="${serviceDigest}"`),
  ).rejects.toThrow("service.image");
});

test("with service.image empty, the image is the tagged repository, or the digest of image.digest, as before", async () => {
  expect(imageOf(await render())).toBe("kore/agent-runtime:0.1.0");
  expect(imageOf(await render(`image.digest="${serviceDigest}"`))).toBe(
    `kore/agent-runtime@${serviceDigest}`,
  );
});

test("service.image meets requireImageDigest, so the chart renders with both set", async () => {
  expect(
    imageOf(await render("requireImageDigest=true", `service={"image":"${serviceImage}"}`)),
  ).toBe(serviceImage);
});
