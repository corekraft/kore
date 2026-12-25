import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { zstdCompressSync } from "node:zlib";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { renderedOnCluster } from "./agent-substrate-api-slice-support.js";
import { rendered } from "./agent-substrate-store-render-support.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
const name = "golden-digest";
const ledger = "golden-snapshot-digests";
const setup = "agent-runtime-substrate-setup";
const tag = "6b1f2c9e-4d7a-4f0b-9a3e-2c8d5e1f7a90";

interface Pod {
  metadata: { labels: Record<string, string> };
  spec: {
    containers: {
      args: string[];
      env: {
        name: string;
        value?: string;
        valueFrom?: { secretKeyRef: { name: string; key: string } };
      }[];
    }[];
  };
}

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
  rules?: unknown[];
  subjects?: { name: string }[];
  spec: {
    suspend: boolean;
    jobTemplate: { spec: { backoffLimit: number; template: Pod } };
    podSelector: unknown;
    policyTypes: string[];
    ingress: { from: unknown[] }[];
    egress: unknown[];
  };
}

const manifests = async (values: string[] = []) =>
  (await rendered(values)) as unknown as Manifest[];

async function object(kind: string, called: string, values: string[] = []) {
  return (await manifests(values)).find(
    (m) => m.kind === kind && m.metadata.name === called,
  )!;
}

async function job(mode: string) {
  const cron = await object("CronJob", `${name}-${mode}`);
  return { cron, pod: cron.spec.jobTemplate.spec.template };
}

test.each(["record", "verify"])(
  "makes a suspended CronJob for the %s mode, so a person starts each run",
  async (mode) => {
    const { cron, pod } = await job(mode);
    expect(cron.metadata.namespace).toBe("ate-system");
    expect(cron.spec.suspend).toBe(true);
    expect(cron.spec.jobTemplate.spec.backoffLimit).toBe(0);
    expect(pod.metadata.labels).toEqual({ app: name });
    expect(pod.spec.containers[0]!.args).toEqual(["/script/main.mjs", mode]);
  },
);

test("lets its ServiceAccount get and update only the one ConfigMap", async () => {
  const bound = (await manifests()).filter((m) =>
    m.subjects?.some((subject) => subject.name === name),
  );
  expect(bound.map((m) => [m.kind, m.metadata.namespace])).toEqual([
    ["RoleBinding", setup],
  ]);
  const role = await object("Role", name);
  expect(role.rules).toEqual([
    {
      apiGroups: [""],
      resources: ["configmaps"],
      resourceNames: [ledger],
      verbs: ["get", "update"],
    },
  ]);
  expect((await object("ConfigMap", ledger)).data).toBeUndefined();
});

const toStore = {
  to: [{ podSelector: { matchLabels: { app: "ate-golden-store" } } }],
  ports: [{ protocol: "TCP", port: 8333 }],
};

async function policyOnCluster(addresses: string[], ports: number[]) {
  const found = (await renderedOnCluster({
    addresses,
    ports,
  })) as unknown as Manifest[];
  return found.find(
    (m) => m.kind === "NetworkPolicy" && m.metadata.name === name,
  )!;
}

test.each([
  [["192.0.2.10"], ["192.0.2.10/32"]],
  [
    ["192.0.2.10", "198.51.100.7"],
    ["192.0.2.10/32", "198.51.100.7/32"],
  ],
])(
  "lets the pod reach only the store and the Kubernetes API at %j, on the port of the cluster",
  async (addresses, cidrs) => {
    const policy = await policyOnCluster(addresses, [6443]);
    expect(policy.spec.podSelector).toEqual({ matchLabels: { app: name } });
    expect(policy.spec.policyTypes).toEqual(["Ingress", "Egress"]);
    expect(policy.spec.ingress).toEqual([]);
    expect(policy.spec.egress).toEqual([
      toStore,
      {
        to: cidrs.map((cidr) => ({ ipBlock: { cidr } })),
        ports: [{ protocol: "TCP", port: 6443 }],
      },
    ]);
  },
);

test.each<[string, string[], number[]]>([
  ["no address", [], [6443]],
  ["no port", ["192.0.2.10"], []],
])(
  "stops the install when the cluster gives %s of its Kubernetes API",
  async (_what, addresses, ports) => {
    await expect(policyOnCluster(addresses, ports)).rejects.toThrow(
      /gives no address or no port of the Kubernetes API.*run kore platform up again/,
    );
  },
);

test("names a placeholder that is no address when no cluster is read, so no cluster accepts it", async () => {
  const policy = await object("NetworkPolicy", name);
  expect(policy.spec.egress).toEqual([
    toStore,
    {
      to: [
        {
          ipBlock: {
            cidr: "the-kubernetes-api-address-was-not-read-install-with-kore-platform-up",
          },
        },
      ],
      ports: [{ protocol: "TCP", port: 443 }],
    },
  ]);
});

test("lets the store admit the Job by the label of its pod", async () => {
  const policy = await object("NetworkPolicy", "ate-golden-store");
  expect(policy.spec.ingress[0]!.from).toContainEqual({
    podSelector: { matchLabels: { app: name } },
  });
});

async function given(mode: string) {
  const { pod } = await job(mode);
  const env: Record<string, string> = {
    KUBERNETES_SERVICE_HOST: "10.43.0.1",
    KUBERNETES_SERVICE_PORT: "443",
    ATE_GOLDEN_STORE_SERVICE_HOST: "10.43.7.7",
    ATE_GOLDEN_STORE_SERVICE_PORT: "8333",
  };
  const secretKeys: string[] = [];
  for (const entry of pod.spec.containers[0]!.env) {
    if (entry.value !== undefined) {
      env[entry.name] = entry.value;
    } else {
      const ref = entry.valueFrom!.secretKeyRef;
      secretKeys.push(`${ref.name}/${ref.key}`);
      env[entry.name] = `made-up ${ref.key}`;
    }
  }
  return { env, secretKeys };
}

const files: Record<string, Buffer> = {
  "manifest.json": Buffer.from("{}"),
  "pages.img.zstd": zstdCompressSync(Buffer.from("made-up pages")),
};
const prefix = `atespaces/agent-runtime/tags/${tag}/`;

async function run(
  mode: string,
  fail?: (url: URL) => boolean,
  code = "ETIMEDOUT",
  waits: number[] = [],
) {
  const { env } = await given(mode);
  const file = join(await findRoot(), scripts, "job.mjs");
  const { digestJob } = await import(pathToFileURL(file).href);
  const written: { data: Record<string, string> }[] = [];
  const outcome = await digestJob({
    mode,
    env,
    token: "a made-up token",
    wait: async (milliseconds: number) => {
      waits.push(milliseconds);
    },
    now: () => new Date("2026-12-30T10:00:00Z"),
    fetch: async (asked: string | URL, init: RequestInit = {}) => {
      const url = new URL(asked);
      if (fail?.(url)) {
        throw new TypeError("fetch failed", {
          cause: { code, address: url.hostname },
        });
      }
      if (url.host === "10.43.7.7:8333") {
        if (url.searchParams.has("list-type")) {
          const keys = Object.keys(files).map(
            (key) => `<Contents><Key>${prefix}${key}</Key></Contents>`,
          );
          return new Response(
            `<ListBucketResult>${keys.join("")}</ListBucketResult>`,
          );
        }
        const stored = files[url.pathname.split("/").at(-1)!]!;
        return new Response(new Uint8Array(stored));
      }
      expect(url.href).toBe(
        `https://10.43.0.1/api/v1/namespaces/${setup}/configmaps/${ledger}`,
      );
      if (init.method === "PUT") {
        written.push(JSON.parse(init.body as string));
      }
      return new Response(JSON.stringify({ metadata: { name: ledger } }));
    },
  });
  return { outcome, written };
}

test("records the store into the ConfigMap with the settings that the chart gives", async () => {
  const { outcome, written } = await run("record");
  expect(outcome.passed).toBe(true);
  const record = JSON.parse(written[0]!.data["digests.json"]!);
  expect(record.snapshots[0].snapshotUri).toBe(
    `s3://ate-golden/atespaces/agent-runtime/tags/${tag}`,
  );
  expect(record.snapshots[0].recordedAt).toBe("2026-12-30T10:00:00.000Z");
});

test("reads the store with the reader keys of the Secret", async () => {
  expect((await given("verify")).secretKeys).toEqual([
    "ate-golden-store/reader-access-key-id",
    "ate-golden-store/reader-secret-access-key",
  ]);
});

test("says to check the store pod when it cannot reach the store", async () => {
  await expect(
    run("record", (url) => url.host === "10.43.7.7:8333"),
  ).rejects.toThrow(
    /at 10\.43\.7\.7:8333 \(ETIMEDOUT\)\. Check that the pod of ate-golden-store is ready/,
  );
});

const atStore = (url: URL) => url.host === "10.43.7.7:8333";

test("records the digest when the store refuses the first connection and then answers", async () => {
  const waits: number[] = [];
  let refusals = 1;
  const { written } = await run(
    "record",
    (url) => atStore(url) && refusals-- > 0,
    "ECONNREFUSED",
    waits,
  );
  expect(written).toHaveLength(1);
  expect(waits).toEqual([2000]);
});

test("stops after five tries at a store that refuses each connection, and names them", async () => {
  const waits: number[] = [];
  await expect(run("verify", atStore, "ECONNREFUSED", waits)).rejects.toThrow(
    /at 10\.43\.7\.7:8333 \(ECONNREFUSED, 5 tries\)\. Check that the pod of ate-golden-store is ready/,
  );
  expect(waits).toEqual([2000, 2000, 2000, 2000]);
});

test("does not try the store again after another error", async () => {
  const waits: number[] = [];
  await expect(run("record", atStore, "ETIMEDOUT", waits)).rejects.toThrow(
    /\(ETIMEDOUT\)/,
  );
  expect(waits).toEqual([]);
});

test("says that the address of the Kubernetes API can have changed, and prints no address", async () => {
  const failure = await run("record", (url) => url.host === "10.43.0.1").catch(
    (error: unknown) => inspect(error),
  );
  expect(failure).toContain(
    "Cannot reach the Kubernetes API (ETIMEDOUT). The address of the API server can have changed since the install. Run `kore platform up --environment <environment>` again.",
  );
  expect(failure).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
});

test("gives back an error of the Kubernetes API that has no code, with its message and cause", async () => {
  const broken = new TypeError("made-up failure", {
    cause: new Error("made-up cause"),
  });
  await expect(
    run("record", (url) => {
      if (url.host === "10.43.0.1") {
        throw broken;
      }
      return false;
    }),
  ).rejects.toBe(broken);
});
