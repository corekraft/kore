import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { rendered } from "./agent-substrate-store-render-support.js";

const chart = "infra/charts/platform-substrate";

interface Container {
  name: string;
  image: string;
  env?: { name: string; value: string }[];
  lifecycle?: { postStart: { exec: { command: string[] } } };
  resources?: unknown;
  securityContext?: Record<string, unknown>;
  volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
}

interface Workload {
  spec: {
    replicas: number;
    template: {
      spec: {
        securityContext: Record<string, unknown>;
        initContainers: Container[];
        containers: Container[];
        volumes: { name: string; configMap?: { name: string } }[];
      };
    };
    volumeClaimTemplates: {
      metadata: { name: string; labels?: Record<string, string> };
      spec: Record<string, unknown>;
    }[];
  };
}

async function upstreamFile(path: string) {
  return await readFile(
    join(await findRoot(), chart, "upstream", path),
    "utf8",
  );
}

async function upstreamDatabase() {
  const source = await upstreamFile(
    "manifests/ate-install/postgres/postgres.yaml",
  );
  return parseAllDocuments(source, { version: "1.1" }).map((document) =>
    document.toJS(),
  );
}

async function installed(kind: string, name: string) {
  return (await rendered()).find(
    (m) => m.kind === kind && m.metadata.name === name,
  )! as unknown;
}

async function database() {
  return (await installed("StatefulSet", "postgres")) as Workload;
}

async function containers() {
  const { spec } = await database();
  return [
    ...spec.template.spec.initContainers,
    ...spec.template.spec.containers,
  ];
}

test("installs the configuration and the Service of upstream with no change", async () => {
  const [configuration, service] = await upstreamDatabase();
  expect(await installed("ConfigMap", "postgres-config")).toEqual(
    configuration,
  );
  expect(await installed("Service", "postgres")).toEqual(service);
});

test("gives each container of the database a memory limit and no CPU limit", async () => {
  expect((await containers()).map((c) => [c.name, c.resources])).toEqual([
    [
      "tls-reloader",
      {
        requests: { cpu: "10m", memory: "32Mi" },
        limits: { memory: "32Mi" },
      },
    ],
    [
      "postgres",
      {
        requests: { cpu: "250m", memory: "512Mi" },
        limits: { memory: "512Mi" },
      },
    ],
  ]);
});

test("keeps the data on a claim of 10 GiB that no backup covers", async () => {
  expect((await database()).spec.volumeClaimTemplates).toEqual([
    {
      metadata: {
        name: "data",
        labels: { app: "postgres", "platform.kore.dev/retention": "Delete" },
      },
      spec: {
        accessModes: ["ReadWriteOnce"],
        storageClassName: "kore-standard",
        resources: { requests: { storage: "10Gi" } },
      },
    },
  ]);
});

test("admits only ate-api-server to the database, on its port", async () => {
  const policy = (await installed("NetworkPolicy", "postgres")) as {
    spec: unknown;
  };
  expect(policy.spec).toEqual({
    podSelector: { matchLabels: { app: "postgres" } },
    policyTypes: ["Ingress"],
    ingress: [
      {
        from: [{ podSelector: { matchLabels: { app: "ate-api-server" } } }],
        ports: [{ protocol: "TCP", port: "postgres" }],
      },
    ],
  });
});

test("gives each container only the rights that its own start needs", async () => {
  const hardened = {
    allowPrivilegeEscalation: false,
    seccompProfile: { type: "RuntimeDefault" },
  };
  expect((await containers()).map((c) => c.securityContext)).toEqual([
    { ...hardened, runAsUser: 70, capabilities: { drop: ["ALL"] } },
    {
      ...hardened,
      capabilities: {
        drop: ["ALL"],
        add: ["CHOWN", "DAC_OVERRIDE", "FOWNER", "SETGID", "SETUID"],
      },
    },
  ]);
});

test("mounts the unchanged setup script of upstream where the database reads it", async () => {
  const name = "postgres-setup";
  const script = (await installed("ConfigMap", name)) as {
    data: Record<string, string>;
  };
  expect(script.data).toEqual({
    "setup.sql": await upstreamFile("pkg/postgressetup/setup.sql"),
  });
  const { spec } = await database();
  expect(spec.template.spec.volumes).toContainEqual({
    name: "setup",
    configMap: { name },
  });
  expect(spec.template.spec.containers[0]!.volumeMounts).toContainEqual({
    name: "setup",
    mountPath: "/etc/substrate-setup",
    readOnly: true,
  });
});

test("makes the roles and the schema that ate-api-server uses, in one transaction at each start", async () => {
  const server = (await installed("ConfigMap", "ate-api-server-envvars")) as {
    data: Record<string, string>;
  };
  const user = (key: string) => new URL(server.data[key]!).username;
  const [postgres] = (await database()).spec.template.spec.containers;
  const script = postgres!.lifecycle!.postStart.exec.command.at(-1)!;
  expect(script.split("\n")[0]).toBe(
    "until nc -z 127.0.0.1 5432; do sleep 1; done",
  );
  expect(script).toContain("--single-transaction --set=ON_ERROR_STOP=1");
  expect(
    Object.fromEntries(
      [...script.matchAll(/--set=(substrate_\w+)=(\S*)/g)].map((m) => [
        m[1],
        m[2],
      ]),
    ),
  ).toEqual({
    substrate_schema: server.data["ATE_API_POSTGRES_SCHEMA"],
    substrate_owner_role: server.data["ATE_API_POSTGRES_OWNER_ROLE"],
    substrate_owner_user: user("ATE_API_POSTGRES_OWNER_CONNECTION_STRING"),
    substrate_owner_password: "",
    substrate_readwrite_role: server.data["ATE_API_POSTGRES_READ_WRITE_ROLE"],
    substrate_readwrite_user: user(
      "ATE_API_POSTGRES_READ_WRITE_CONNECTION_STRING",
    ),
    substrate_readwrite_password: "",
  });
});

test("changes nothing else of the database of upstream", async () => {
  const set = (await upstreamDatabase())[2] as Workload;
  const ours = await database();
  const strip = (workload: Workload) => {
    const copy = structuredClone(workload);
    const pod = copy.spec.template.spec;
    for (const container of [...pod.initContainers, ...pod.containers]) {
      delete container.resources;
      delete container.securityContext;
      container.image = container.image.replace(/:[^@]+@/, "@");
      container.volumeMounts = container.volumeMounts.filter(
        (mount) => mount.name !== "setup",
      );
      delete container.lifecycle;
    }
    pod.volumes = pod.volumes.filter((volume) => volume.name !== "setup");
    delete (copy.spec.template as { metadata?: { annotations?: unknown } })
      .metadata?.annotations;
    copy.spec.volumeClaimTemplates = [];
    return copy;
  };
  expect(strip(ours)).toEqual(strip(set));
});

test("keeps the start script of upstream between the wait and the setup", async () => {
  const start = (workload: Workload) =>
    workload.spec.template.spec.containers[0]!.lifecycle!.postStart.exec
      .command;
  const upstreamStart = start((await upstreamDatabase())[2] as Workload);
  const ours = start(await database());
  expect(ours.slice(0, -1)).toEqual(upstreamStart.slice(0, -1));
  expect(ours.at(-1)).toContain(`\n${upstreamStart.at(-1)!}`);
});

test("renders nothing of the identity server that Kore leaves out", async () => {
  const named = (await rendered()).filter((m) =>
    JSON.stringify(m).includes("ate-idp-server"),
  );
  expect(named.map((m) => `${m.kind}/${m.metadata.name}`)).toEqual([]);
});
