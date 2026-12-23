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

test("points the object-store plugin of atelet at the store that the values name, over S3", async () => {
  const daemonSet = ateletOf(
    await rendered("platform-substrate", [
      "store.endpoint=http://elsewhere:9000",
      "store.region=eu-test-1",
    ]),
  );
  const [plugin] = podOf(daemonSet).initContainers;
  const set = (plugin!.env ?? [])
    .filter((e) => /^(ATE_STORAGE_BACKEND|AWS_)/.test(e.name) && !e.valueFrom)
    .map((e) => [e.name, e.value]);
  expect(Object.fromEntries(set)).toEqual({
    ATE_STORAGE_BACKEND: "s3",
    AWS_ENDPOINT_URL: "http://elsewhere:9000",
    AWS_REGION: "eu-test-1",
    AWS_S3_USE_PATH_STYLE: "true",
  });
});

test("leaves half of the memory limit of atelet's plugin outside its upload buffers", async () => {
  const [plugin] = podOf(await atelet()).initContainers;
  expect(plugin!.resources).toMatchObject({ limits: { memory: "512Mi" } });
  expect(
    plugin!.args!.filter((arg) => arg.startsWith("--upload-memory-budget")),
  ).toEqual(["--upload-memory-budget=256Mi"]);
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

test("changes in the upstream atelet only the images, the memory, the host paths, the credential provider and the store", async () => {
  const kept = (daemonSet: DaemonSet) => {
    const copy = structuredClone(daemonSet);
    const pod = podOf(copy);
    delete (copy.spec.template as { metadata?: unknown }).metadata;
    const removed = pod.volumes
      .filter(
        ({ hostPath }) =>
          hostPath &&
          !["/var/lib/ate", "/var/lib/atelet"].includes(hostPath.path),
      )
      .map(({ name }) => name);
    pod.volumes = pod.volumes.filter(({ name }) => !removed.includes(name));
    for (const container of containersOf(copy)) {
      delete container.resources;
      container.image = "";
      if (container.args) {
        container.args = container.args.filter(
          (arg) =>
            !/^--(image-credential-provider-|upload-memory-budget=)/.test(arg),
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

test("renders the ServiceAccount and the pod quota of atelet as upstream wrote them", async () => {
  const own = (manifests: Manifest[]) =>
    manifests.filter(
      ({ kind, metadata }) =>
        ["ServiceAccount", "ResourceQuota"].includes(kind) &&
        metadata.name.startsWith("atelet"),
    );
  const expected = own(await upstream("platform-substrate"));
  expect(expected).toHaveLength(2);
  expect(own(await rendered("platform-substrate"))).toEqual(expected);
});
