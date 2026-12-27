import { inspect } from "node:util";
import { expect, test } from "vitest";
import { renderedOnCluster } from "./agent-substrate-api-slice-support.js";
import {
  ledger,
  name,
  setup,
  tag,
  manifests,
  object,
  job,
  given,
  run,
  type Manifest,
} from "./agent-substrate-golden-job-support.js";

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
      /gives no address or no port of the Kubernetes API.*run kore platform up --environment <environment> again/,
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
  "ECONNREFUSED",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
])(
  "says that the address of the Kubernetes API can have changed after %s, and prints no address",
  async (code) => {
    const failure = await run(
      "record",
      (url) => url.host === "10.43.0.1",
      code,
    ).catch((error: unknown) => inspect(error));
    expect(failure).toContain(
      `Cannot reach the Kubernetes API (${code}). The address of the API server can have changed since the install. Run \`kore platform up --environment <environment>\` again, then run the Job again.`,
    );
    expect(failure).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  },
);

test.each([undefined, "ECONNRESET", "CERT_HAS_EXPIRED"])(
  "gives back an error of the Kubernetes API with the code %s unchanged",
  async (code) => {
    const broken = new TypeError("made-up failure", { cause: { code } });
    await expect(
      run("record", (url) => {
        if (url.host === "10.43.0.1") {
          throw broken;
        }
        return false;
      }),
    ).rejects.toBe(broken);
  },
);
