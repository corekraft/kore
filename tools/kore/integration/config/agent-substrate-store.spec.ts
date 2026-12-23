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
          lifecycle?: { postStart: { exec: { command: string[] } } };
          readinessProbe?: { exec?: { command: string[] } };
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

test("listens to the network only with S3, and serves no IAM API that could change the rights", async () => {
  expect((await pod()).containers[0]!.args).toEqual([
    "server",
    "-dir=/data",
    "-ip=127.0.0.1",
    "-ip.bind=127.0.0.1",
    "-s3",
    "-s3.ip.bind=0.0.0.0",
    "-s3.config=/cfg/s3.json",
    "-s3.iam=false",
    "-s3.port.iceberg=0",
    "-s3.port.lance=0",
  ]);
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

test("makes the bucket of the snapshot location at start, and counts ready only when it is there", async () => {
  const [container] = (await pod()).containers;
  const script = container!.lifecycle!.postStart.exec.command.join(" ");
  expect(script).toContain("s3.bucket.create -name ate-golden");
  expect(script).toContain("/buckets/ate-golden/");
  expect(container!.readinessProbe!.exec!.command.join(" ")).toContain(
    "/buckets/ate-golden/",
  );
});

test("says why the bucket was not made, with the last answer of the store", async () => {
  const [, , script] = (await pod()).containers[0]!.lifecycle!.postStart.exec
    .command;
  const bin = await mkdtemp(join(tmpdir(), "substrate-store-"));
  const stubs = {
    wget: "exit 1",
    sleep: "exit 0",
    weed: "echo 'error: the master has no leader'; exit 1",
  };
  try {
    for (const [name, body] of Object.entries(stubs)) {
      await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    await expect(
      run("sh", ["-c", script!], { env: { PATH: `${bin}:/usr/bin:/bin` } }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining(
        "The store did not make the bucket ate-golden in 120 seconds. Last answer of weed shell: error: the master has no leader. Read the events of the pod ate-golden-store-0.",
      ) as string,
    });
  } finally {
    await rm(bin, { recursive: true, force: true });
  }
});

test("runs as an unprivileged user with a read-only root, and with no token of the cluster", async () => {
  const spec = await pod();
  expect(spec.automountServiceAccountToken).toBe(false);
  expect(spec.securityContext).toEqual({
    runAsNonRoot: true,
    runAsUser: 1000,
    runAsGroup: 1000,
    fsGroup: 1000,
    seccompProfile: { type: "RuntimeDefault" },
  });
  expect(spec.containers[0]!.securityContext).toEqual({
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ["ALL"] },
  });
});

test("keeps the data of the store on a claim of the retained class", async () => {
  const claims = (await object("StatefulSet")).spec!.volumeClaimTemplates!;
  expect(
    claims.map((c) => [
      c.spec.storageClassName,
      c.metadata.labels!["platform.kore.dev/retention"],
    ]),
  ).toEqual([["kore-retained", "Retain"]]);
});

test("counts the component ready only when the store is, after the storage classes", async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  expect(component.readiness).toContain(`statefulset/${store}`);
  expect(component.dependencies).toContain("kore-storage");
});
