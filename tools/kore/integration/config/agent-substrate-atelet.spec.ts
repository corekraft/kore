import { expect, test } from "vitest";
import {
  rbacKinds,
  rendered,
  upstream,
  type Manifest,
} from "./agent-substrate-upstream-render-support.js";

interface Container {
  name: string;
  image: string;
  args?: string[];
  env?: { name: string; value?: string; valueFrom?: unknown }[];
  resources?: unknown;
  ports?: unknown[];
  volumeMounts?: { name: string; mountPath: string }[];
}

interface PodSpec {
  serviceAccountName?: string;
  initContainers: Container[];
  containers: Container[];
  volumes: { name: string; hostPath?: { path: string } }[];
}

interface DaemonSet extends Manifest {
  spec: { template: { spec: PodSpec } };
}

function ateletOf(manifests: Manifest[]): DaemonSet {
  const found = manifests.filter(({ kind }) => kind === "DaemonSet");
  expect(found.map(({ metadata }) => metadata.name)).toEqual(["atelet"]);
  return found[0] as DaemonSet;
}

const podOf = (daemonSet: DaemonSet) => daemonSet.spec.template.spec;

const containersOf = (daemonSet: DaemonSet) => [
  ...podOf(daemonSet).initContainers,
  ...podOf(daemonSet).containers,
];

type Sizes = Record<string, Record<string, string> | undefined>;

async function atelet() {
  return ateletOf(await rendered("platform-substrate"));
}

test("mounts in atelet the two host paths of Agent Substrate, and no other host path", async () => {
  const daemonSet = await atelet();
  const { volumes } = podOf(daemonSet);
  expect(
    volumes.flatMap(({ hostPath }) => (hostPath ? [hostPath.path] : [])),
  ).toEqual(["/var/lib/ate", "/var/lib/atelet"]);
  const names = volumes.map(({ name }) => name);
  for (const { name, volumeMounts } of containersOf(daemonSet)) {
    for (const mount of volumeMounts ?? []) {
      expect(names, `${name} mounts ${mount.mountPath}`).toContain(mount.name);
    }
  }
});

test("gives the store of the values, over S3 with its writer keys, only to atelet's object-store plugin", async () => {
  const daemonSet = ateletOf(
    await rendered("platform-substrate", [
      "store.endpoint=http://elsewhere:9000",
      "store.region=eu-test-1",
    ]),
  );
  const set = containersOf(daemonSet).flatMap(({ name, env }) =>
    (env ?? [])
      .filter((entry) => /^(ATE_STORAGE_BACKEND|AWS_)/.test(entry.name))
      .map((entry) => [
        `${name} ${entry.name}`,
        entry.value ?? JSON.stringify(entry.valueFrom),
      ]),
  );
  const writerKey = expect.stringContaining('"name":"ate-golden-store"');
  expect(Object.fromEntries(set)).toEqual({
    "objectstore-plugin ATE_STORAGE_BACKEND": "s3",
    "objectstore-plugin AWS_ENDPOINT_URL": "http://elsewhere:9000",
    "objectstore-plugin AWS_REGION": "eu-test-1",
    "objectstore-plugin AWS_S3_USE_PATH_STYLE": "true",
    "objectstore-plugin AWS_ACCESS_KEY_ID": writerKey,
    "objectstore-plugin AWS_SECRET_ACCESS_KEY": writerKey,
  });
});

test("gives no part of the chart a system-critical priority class, so that no pod of it preempts as critical", async () => {
  const original = ateletOf(await upstream("platform-substrate"));
  expect(podOf(original)).toHaveProperty(
    "priorityClassName",
    "system-cluster-critical",
  );
  const manifests = await rendered("platform-substrate");
  const pod = podOf(ateletOf(manifests));
  expect(pod).not.toHaveProperty("priorityClassName");
  expect(pod).not.toHaveProperty("priority");
  expect(JSON.stringify(manifests)).not.toMatch(
    /system-(cluster|node)-critical/,
  );
});

test("leaves half of the memory limit of atelet's plugin outside its upload buffers", async () => {
  const [plugin] = podOf(await atelet()).initContainers;
  expect(plugin!.resources).toMatchObject({ limits: { memory: "512Mi" } });
  expect(
    plugin!.args!.filter((arg) => arg.startsWith("--upload-memory-budget")),
  ).toEqual(["--upload-memory-budget=256Mi"]);
});

test("opens no port of the node: no pod of the chart sets a host port or the host network", async () => {
  const pods = (await rendered("platform-substrate")).flatMap(
    ({ metadata, spec }) => {
      const template = spec?.["template"] as { spec?: PodSpec } | undefined;
      return template?.spec
        ? [{ name: metadata.name, pod: template.spec }]
        : [];
    },
  );
  expect(pods.map(({ name }) => name)).toEqual(
    expect.arrayContaining(["ate-api-server", "ate-controller", "atelet"]),
  );
  for (const { name, pod } of pods) {
    expect(pod, name).not.toHaveProperty("hostNetwork");
    const containers = [...(pod.initContainers ?? []), ...pod.containers];
    expect(
      containers.flatMap(({ ports }) => ports ?? []),
      name,
    ).not.toContainEqual(
      expect.objectContaining({ hostPort: expect.anything() }),
    );
  }
});

test("bounds the sandbox asset staging of atelet's plugin below the size limit of its volume", async () => {
  const pod = podOf(await atelet());
  expect(
    pod.initContainers[0]!.args!.filter((arg) =>
      arg.startsWith("--asset-staging-capacity"),
    ),
  ).toEqual(["--asset-staging-capacity=1Gi"]);
  expect(pod.volumes.find(({ name }) => name === "asset-staging")).toEqual({
    name: "asset-staging",
    emptyDir: { sizeLimit: "2Gi" },
  });
});

test("gives atelet no image credential provider of the node", async () => {
  const daemonSet = await atelet();
  const found = containersOf(daemonSet).flatMap(({ args, volumeMounts }) => [
    ...(args ?? []),
    ...(volumeMounts ?? []).map(({ mountPath }) => mountPath),
  ]);
  expect(found.filter((word) => word.includes("credential-provider"))).toEqual(
    [],
  );
});

test("binds atelet to no role that reads a Secret", async () => {
  const manifests = (await rendered("platform-substrate")).filter(({ kind }) =>
    rbacKinds.includes(kind),
  );
  const roles = manifests
    .filter(({ subjects }) => subjects?.some(({ name }) => name === "atelet"))
    .map(({ metadata, roleRef }) =>
      manifests.find(
        (role) =>
          role.kind === roleRef!.kind &&
          role.metadata.name === roleRef!.name &&
          (role.kind === "ClusterRole" ||
            role.metadata.namespace === metadata.namespace),
      ),
    );
  expect(roles).toHaveLength(3);
  const resources = roles.flatMap((role) =>
    role!.rules!.flatMap((rule) => rule.resources ?? []),
  );
  expect(resources.filter((name) => /^(\*|secrets)$/.test(name))).toEqual([]);
});

test("changes in the upstream atelet only the images, the memory, the host paths, the credential provider, the priority class and the store, and keeps its CPU", async () => {
  const kept = (daemonSet: DaemonSet) => {
    const copy = structuredClone(daemonSet);
    const pod = podOf(copy);
    delete (copy.spec.template as { metadata?: unknown }).metadata;
    delete (pod as { priorityClassName?: string }).priorityClassName;
    const removed = pod.volumes
      .filter(
        ({ hostPath }) =>
          hostPath &&
          !["/var/lib/ate", "/var/lib/atelet"].includes(hostPath.path),
      )
      .map(({ name }) => name);
    pod.volumes = pod.volumes
      .filter(({ name }) => !removed.includes(name))
      .map((volume) =>
        volume.name === "asset-staging"
          ? { name: volume.name, emptyDir: {} }
          : volume,
      );
    for (const container of containersOf(copy)) {
      const { requests, limits } = container.resources as Sizes;
      delete requests!["memory"];
      delete limits?.["memory"];
      container.resources = { requests, limited: Object.keys(limits ?? {}) };
      container.image = "";
      if (container.args) {
        container.args = container.args.filter(
          (arg) =>
            !/^--(image-credential-provider-|upload-memory-budget=|asset-staging-capacity=)/.test(
              arg,
            ),
        );
      }
      if (container.env) {
        container.env = container.env.filter(
          ({ name }) => !/^(ATE_STORAGE_BACKEND|AWS_.*)$/.test(name),
        );
      }
      container.volumeMounts = container.volumeMounts!.filter(
        ({ name }) => !removed.includes(name),
      );
    }
    return copy;
  };
  const original = ateletOf(await upstream("platform-substrate"));
  expect(kept(await atelet())).toEqual(kept(original));
});
