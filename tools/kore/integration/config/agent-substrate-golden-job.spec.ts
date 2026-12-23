import { expect, test } from "vitest";
import { rendered } from "./agent-substrate-store-render-support.js";

const name = "golden-digest";
const ledger = "golden-snapshot-digests";
const setup = "agent-runtime-substrate-setup";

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
