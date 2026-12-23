import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const store = "ate-golden-store";

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec?: Record<string, unknown> & {
    template?: {
      spec: {
        automountServiceAccountToken?: boolean;
        securityContext?: Record<string, unknown>;
        containers: {
          args?: string[];
          command?: string[];
          lifecycle?: { postStart: { exec: { command: string[] } } };
          name?: string;
          image?: string;
          env?: { name: string; valueFrom?: unknown }[];
          ports?: { name: string; containerPort: number }[];
          resources?: unknown;
          readinessProbe?: {
            exec?: { command: string[] };
            httpGet?: { path: string; port: string };
          };
          livenessProbe?: { tcpSocket?: { port: string } };
          securityContext?: Record<string, unknown>;
          volumeMounts?: { name: string; mountPath: string }[];
        }[];
        volumes?: {
          name: string;
          secret?: {
            secretName: string;
            items?: { key: string; path: string }[];
          };
        }[];
      };
    };
    volumeClaimTemplates?: {
      metadata: { labels?: Record<string, string> };
      spec: { storageClassName?: string };
    }[];
  };
}

async function rendered(values: string[] = []): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    join(await findRoot(), "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    ...values,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

async function object(kind: string, values: string[] = []) {
  return (await rendered(values)).find(
    (m) => m.kind === kind && m.metadata.name === store,
  )!;
}

async function pod(values: string[] = []) {
  return (await object("StatefulSet", values)).spec!.template!.spec;
}

async function mountedIdentities(values: string[] = []) {
  const { containers, volumes } = await pod(values);
  const volume = volumes!.find((v) => v.secret)!;
  const mount = containers[0]!.volumeMounts!.find(
    (m) => m.name === volume.name,
  )!;
  return {
    secret: volume.secret!.secretName,
    items: volume.secret!.items,
    read: containers[0]!.args!.filter((a) => a.startsWith("-s3.config=")),
    at: mount.mountPath,
  };
}

test("gives the store the closed identities file, and the open one only when store.substrateWrites is true", async () => {
  const closed = {
    secret: store,
    items: [{ key: "s3-closed.json", path: "s3.json" }],
    read: ["-s3.config=/cfg/s3.json"],
    at: "/cfg",
  };
  expect(await mountedIdentities()).toEqual(closed);
  expect(
    await mountedIdentities(["--set", "store.substrateWrites=true"]),
  ).toEqual({
    ...closed,
    items: [{ key: "s3-open.json", path: "s3.json" }],
  });
});

test.each(["false", "true", "no"])(
  "refuses the string %s for store.substrateWrites, so that a string never opens the store",
  async (value) => {
    await expect(
      rendered(["--set-string", `store.substrateWrites=${value}`]),
    ).rejects.toThrow(
      "store.substrateWrites is not a boolean. Set it to true or false, with no quotes.",
    );
  },
);

test("binds every port of the store to loopback, and serves no IAM API that could change the rights", async () => {
  expect((await pod()).containers[0]!.args).toEqual([
    "server",
    "-dir=/data",
    "-ip=127.0.0.1",
    "-ip.bind=127.0.0.1",
    "-s3",
    "-s3.ip.bind=127.0.0.1",
    "-s3.config=/cfg/s3.json",
    "-s3.iam=false",
    "-s3.port.iceberg=0",
    "-s3.port.lance=0",
    "-master.telemetry=false",
  ]);
});

test("lets only a forwarder of the same image listen to the network, with no key and no data of the store", async () => {
  const [main, forwarder] = (await pod()).containers;
  expect(forwarder).toMatchObject({
    name: `${store}-forwarder`,
    image: main!.image,
    securityContext: main!.securityContext,
    env: [
      {
        name: "POD_IP",
        valueFrom: { fieldRef: { fieldPath: "status.podIP" } },
      },
    ],
    ports: [{ name: "s3", containerPort: 8333 }],
    resources: {
      requests: { memory: "192Mi" },
      limits: { memory: "192Mi" },
    },
  });
  expect(forwarder!.volumeMounts).toBeUndefined();
  expect(main!.ports).toBeUndefined();
});

test("counts the pod ready and alive only through the forwarder", async () => {
  const forwarder = (await pod()).containers[1]!;
  expect([forwarder.readinessProbe, forwarder.livenessProbe]).toEqual([
    { httpGet: { path: "/healthz", port: "s3" } },
    { tcpSocket: { port: "s3" } },
  ]);
});

test("sends no usage report to the makers of the store", async () => {
  expect((await pod()).containers[0]!.args).toContain(
    "-master.telemetry=false",
  );
});

test("admits only ate-api-server and atelet to the S3 port of the store, and lets the store call nothing", async () => {
  expect((await object("NetworkPolicy")).spec).toEqual({
    podSelector: { matchLabels: { app: store } },
    policyTypes: ["Ingress", "Egress"],
    ingress: [
      {
        from: [
          { podSelector: { matchLabels: { app: "ate-api-server" } } },
          { podSelector: { matchLabels: { app: "atelet" } } },
        ],
        ports: [{ protocol: "TCP", port: 8333 }],
      },
    ],
    egress: [],
  });
});

async function withStubs<T>(
  stubs: Record<string, string>,
  command: string[],
  env: Record<string, string> = {},
): Promise<T> {
  const [program, ...args] = command;
  const bin = await mkdtemp(join(tmpdir(), "substrate-store-"));
  try {
    for (const [name, body] of Object.entries(stubs)) {
      await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    return (await run(program!, args, {
      env: { ...env, PATH: `${bin}:/usr/bin:/bin` },
    })) as T;
  } finally {
    await rm(bin, { recursive: true, force: true });
  }
}

const bucketAfterWeed =
  'test -f "$(dirname "$0")/asked" && cat "$(dirname "$0")/asked"';

test.each([
  [
    "makes a missing bucket of the snapshot location",
    bucketAfterWeed,
    "s3.bucket.create -name ate-golden\n",
  ],
  [
    "asks the store for no new bucket when it is there, so that a restart is safe",
    'test -f "$(dirname "$0")/asked" && echo asked; exit 0',
    "",
  ],
])("%s at start", async (_case, wget, created) => {
  const command = (await pod()).containers[0]!.lifecycle!.postStart.exec
    .command;
  const stubs = {
    wget,
    sleep: "exit 0",
    weed: 'cat > "$(dirname "$0")/asked"',
  };
  await expect(withStubs(stubs, command)).resolves.toMatchObject({
    stdout: created,
  });
});

test.each([
  ["the bucket is not there", "exit 1", "exit 0"],
  ["S3 does not listen", "exit 0", "exit 1"],
])("counts the store not ready while %s", async (_case, wget, nc) => {
  const command = (await pod()).containers[0]!.readinessProbe!.exec!.command;
  await expect(withStubs({ wget, nc }, command)).rejects.toMatchObject({
    code: 1,
  });
});

test("counts the store ready when the bucket is there and S3 listens", async () => {
  const command = (await pod()).containers[0]!.readinessProbe!.exec!.command;
  const asked = 'case "$*" in *"/buckets/ate-golden/"*) exit 0;; esac; exit 1';
  await expect(
    withStubs({ wget: asked, nc: "exit 0" }, command),
  ).resolves.toBeDefined();
});

test("says why the bucket was not made, with the last answer of the store", async () => {
  const command = (await pod()).containers[0]!.lifecycle!.postStart.exec
    .command;
  const stubs = {
    wget: "exit 1",
    sleep: "exit 0",
    weed: "echo 'error: the master has no leader'; exit 1",
  };
  await expect(withStubs(stubs, command)).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining(
      "The store did not make the bucket ate-golden in 120 seconds. Last answer of weed shell: error: the master has no leader. Read the events of the pod ate-golden-store-0.",
    ) as string,
  });
});

test("runs as an unprivileged user with a read-only root, no token of the cluster, and socket buffers of at most 512 KiB", async () => {
  const spec = await pod();
  expect(spec.automountServiceAccountToken).toBe(false);
  expect(spec.securityContext).toEqual({
    runAsNonRoot: true,
    runAsUser: 1000,
    runAsGroup: 1000,
    fsGroup: 1000,
    seccompProfile: { type: "RuntimeDefault" },
    sysctls: [
      { name: "net.ipv4.tcp_rmem", value: "4096 131072 524288" },
      { name: "net.ipv4.tcp_wmem", value: "4096 16384 524288" },
    ],
  });
  expect(spec.containers[0]!.securityContext).toEqual({
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ["ALL"] },
  });
});

test("keeps the snapshots on a claim that no data export covers, because a golden build makes them again", async () => {
  const claims = (await object("StatefulSet")).spec!.volumeClaimTemplates!;
  expect(
    claims.map((c) => [
      c.spec.storageClassName,
      c.metadata.labels!["platform.kore.dev/retention"],
    ]),
  ).toEqual([["kore-standard", "Delete"]]);
});

test("counts the component ready only when the store is, after the storage classes", async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  expect(component.readiness).toContain(`statefulset/${store}`);
  expect(component.dependencies).toContain("kore-storage");
});

test("forwards only from the address of its pod to S3 on loopback", async () => {
  const forwarder = (await pod(["--set", "store.maxConnections=100000"]))
    .containers[1]!;
  const command = forwarder.command!;
  const said = 'echo "$@"';
  await expect(
    withStubs({ nc: said }, command, { POD_IP: "10.0.0.7" }),
  ).resolves.toMatchObject({
    stdout: expect.stringMatching(
      /^-lk -s 10\.0\.0\.7 -p 8333 -e sh -c /,
    ) as string,
  });
  await expect(
    withStubs({ nc: said, timeout: 'shift; exec "$@"' }, [
      "sh",
      "-c",
      'exec sh -c "$1" 9>&2',
      "forwarder",
      command.at(-1)!,
    ]),
  ).resolves.toMatchObject({ stdout: "127.0.0.1 8333\n" });
});
