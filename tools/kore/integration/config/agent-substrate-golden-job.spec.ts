import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { zstdCompressSync } from "node:zlib";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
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

test("lets the pod reach only the store while no address of the API server is set", async () => {
  const policy = await object("NetworkPolicy", name);
  expect(policy.spec.podSelector).toEqual({ matchLabels: { app: name } });
  expect(policy.spec.policyTypes).toEqual(["Ingress", "Egress"]);
  expect(policy.spec.ingress).toEqual([]);
  expect(policy.spec.egress).toEqual([
    {
      to: [{ podSelector: { matchLabels: { app: "ate-golden-store" } } }],
      ports: [{ protocol: "TCP", port: 8333 }],
    },
  ]);
});

test("adds the API server at the addresses that the environment sets, and nothing else", async () => {
  const policy = await object("NetworkPolicy", name, [
    "--set",
    "goldenDigest.apiServerCidrs={10.43.0.1/32,192.168.0.10/32}",
  ]);
  expect(policy.spec.egress[1]).toEqual({
    to: [
      { ipBlock: { cidr: "10.43.0.1/32" } },
      { ipBlock: { cidr: "192.168.0.10/32" } },
    ],
    ports: [
      { protocol: "TCP", port: 443 },
      { protocol: "TCP", port: 6443 },
    ],
  });
  expect(policy.spec.egress).toHaveLength(2);
});

test.each([
  "0.0.0.0/0",
  "8.8.8.8/32",
  "192.0.2.10/32",
  "172.32.0.1/32",
  "192.169.0.1/32",
  "10.0.0.0/8",
  "10.43.0.1/24",
  "10.0.0.256/32",
  "10.43.0.1",
  "fd00::1/128",
])("refuses %s as an address of the API server", async (cidr) => {
  await expect(
    manifests(["--set", `goldenDigest.apiServerCidrs={${cidr}}`]),
  ).rejects.toThrow(
    `goldenDigest.apiServerCidrs holds ${cidr}. Set each entry to one private IPv4 address of the API server with /32.`,
  );
});

test.each(["172.16.0.1/32", "172.31.255.254/32", "10.255.255.255/32"])(
  "takes %s as an address of the API server",
  async (cidr) => {
    const policy = await object("NetworkPolicy", name, [
      "--set",
      `goldenDigest.apiServerCidrs={${cidr}}`,
    ]);
    expect(policy.spec.egress).toHaveLength(2);
  },
);

test("says to give a list when the addresses are one string", async () => {
  await expect(
    manifests(["--set-string", "goldenDigest.apiServerCidrs=10.43.0.1/32"]),
  ).rejects.toThrow("goldenDigest.apiServerCidrs is not a list.");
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

async function run(mode: string, fail?: (url: URL) => boolean) {
  const { env } = await given(mode);
  const file = join(await findRoot(), scripts, "job.mjs");
  const { digestJob } = await import(pathToFileURL(file).href);
  const written: { data: Record<string, string> }[] = [];
  const outcome = await digestJob({
    mode,
    env,
    token: "a made-up token",
    now: () => new Date("2026-12-30T10:00:00Z"),
    fetch: async (asked: string | URL, init: RequestInit = {}) => {
      const url = new URL(asked);
      if (fail?.(url)) {
        throw new TypeError("fetch failed", { cause: { code: "ETIMEDOUT" } });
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

test.each([
  ["10.43.0.1", "Set goldenDigest.apiServerCidrs"],
  ["10.43.7.7:8333", "Check that the pod of ate-golden-store is ready"],
])("says what to do when it cannot reach %s", async (host, action) => {
  await expect(run("record", (url) => url.host === host)).rejects.toThrow(
    new RegExp(`at ${host} \\(ETIMEDOUT\\)\\. .*${action}`),
  );
});
