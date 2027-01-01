import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot, type Repository } from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";

interface ExecOptions {
  cwd?: string | undefined;
}

type Runner = Parameters<typeof platformRender>[1];

export function run(
  command: string,
  args: string[],
  options: ExecOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}
export const release = "kore-agent-runtime";
const chart = "apps/agent-runtime/charts/workload";
export const refusal =
  /Set image\.digest to .* keep the flag agent-runtime-service off/;
export const golden =
  "tools/kore/integration/config/fixtures/agent-runtime-workload-default.golden.yaml";

interface Pod {
  containers: {
    env: { name: string; value?: string }[];
    volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
  }[];
  volumes: { name: string }[];
}

interface NetworkPolicy {
  kind: string;
  spec: { egress: unknown[] };
}

export async function chartRender(...args: string[]): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), chart),
    "--namespace",
    "agent-runtime",
    ...args,
  ]);
  return stdout;
}

export function podOf(stdout: string): Pod {
  const deployment = parseAllDocuments(stdout)
    .map(
      (document) => document.toJS() as { kind: string; spec?: unknown } | null,
    )
    .find((manifest) => manifest?.kind === "Deployment") as {
    spec: { template: { spec: Pod } };
  };
  return deployment.spec.template.spec;
}

export function egressOf(stdout: string): unknown[] {
  const policy = parseAllDocuments(stdout)
    .map((document) => document.toJS() as NetworkPolicy | null)
    .find((manifest) => manifest?.kind === "NetworkPolicy")!;
  return policy.spec.egress;
}

export function setStrings(...pairs: [string, string][]): string[] {
  return pairs.flatMap(([name, value]) => ["--set-string", `${name}=${value}`]);
}

export const grantsValues: [string, string][] = [
  ["grants.baseUrl", "https://grants.made-up.example.invalid"],
  ["grants.caConfigMap", "made-up-grants-ca"],
  ["grants.caKey", "ca.pem"],
  ["grants.clientId", "made-up-client"],
  ["grants.suborg", "acme"],
  ["grants.realmCaConfigMap", "kore-local-ca"],
  ["grants.realmCaKey", "ca.crt"],
  ["grants.realmTokenUrl", "https://realm.made-up.example.invalid/token"],
  ["grants.scope", "made-up-scope"],
  ["grants.tokenAudience", "https://keycloak.example/realms/platform"],
  ["grants.grantsEgress.namespace", "made-up-grants-ns"],
  ["grants.grantsEgress.podLabel", "made-up-grants"],
  ["grants.grantsEgress.podPort", "9443"],
  ["grants.realmEgress.namespace", "made-up-realm-ns"],
  ["grants.realmEgress.podLabel", "made-up-realm"],
  ["grants.realmEgress.podPort", "8444"],
];

export const grantsGatewayValues: [string, string][] = [
  ...grantsValues.filter(([name]) => !name.endsWith(".podLabel")),
  ["grants.grantsEgress.gateway", "kore-gateway"],
  ["grants.realmEgress.gateway", "kore-gateway"],
];

export function grantsOn(...pairs: [string, string][]): string[] {
  return [
    "--set",
    "features.agent-runtime-grants=true",
    ...setStrings(...pairs),
  ];
}

export function withGrant(name: string, value: string): [string, string][] {
  return grantsValues.map(([key, original]) => [
    key,
    key === name ? value : original,
  ]);
}

export async function chartFailure(...args: string[]): Promise<string> {
  try {
    await chartRender(...args);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("helm rendered the chart, but the test expected a failure");
}

export const grantsEgressRule = {
  to: [
    {
      namespaceSelector: {
        matchLabels: {
          "kubernetes.io/metadata.name": "made-up-grants-ns",
        },
      },
      podSelector: {
        matchLabels: { "app.kubernetes.io/name": "made-up-grants" },
      },
    },
  ],
  ports: [
    { protocol: "TCP", port: 9443 },
    { protocol: "TCP", port: 15008 },
  ],
};

export const realmEgressRule = {
  to: [
    {
      namespaceSelector: {
        matchLabels: {
          "kubernetes.io/metadata.name": "made-up-realm-ns",
        },
      },
      podSelector: {
        matchLabels: { "app.kubernetes.io/name": "made-up-realm" },
      },
    },
  ],
  ports: [
    { protocol: "TCP", port: 8444 },
    { protocol: "TCP", port: 15008 },
  ],
};

export const gatewayGrantsEgressRule = {
  to: [
    {
      namespaceSelector: {
        matchLabels: {
          "kubernetes.io/metadata.name": "made-up-grants-ns",
        },
      },
      podSelector: {
        matchLabels: { "gateway.networking.k8s.io/gateway-name": "kore-gateway" },
      },
    },
  ],
  ports: [
    { protocol: "TCP", port: 9443 },
    { protocol: "TCP", port: 15008 },
  ],
};

export const gatewayRealmEgressRule = {
  to: [
    {
      namespaceSelector: {
        matchLabels: {
          "kubernetes.io/metadata.name": "made-up-realm-ns",
        },
      },
      podSelector: {
        matchLabels: { "gateway.networking.k8s.io/gateway-name": "kore-gateway" },
      },
    },
  ],
  ports: [
    { protocol: "TCP", port: 8444 },
    { protocol: "TCP", port: 15008 },
  ],
};

export function expectGrantsEnvironment(stdout: string): void {
  const container = podOf(stdout).containers[0]!;
  const environment = Object.fromEntries(
    container.env.map((entry) => [entry.name, entry.value]),
  );

  expect(environment).toMatchObject({
    AGENTRUNTIME_GRANTS_BASEURL: "https://grants.made-up.example.invalid",
    AGENTRUNTIME_GRANTS_CAFILE: "/var/run/secrets/grants-ca/ca.pem",
    AGENTRUNTIME_GRANTS_CLIENTID: "made-up-client",
    AGENTRUNTIME_GRANTS_SUBORG: "acme",
    AGENTRUNTIME_GRANTS_REALMTOKENURL:
      "https://realm.made-up.example.invalid/token",
    AGENTRUNTIME_GRANTS_REALMCAFILE: "/var/run/secrets/grants-realm-ca/ca.crt",
    AGENTRUNTIME_GRANTS_TOKENFILE: "/var/run/secrets/grants/token",
    AGENTRUNTIME_GRANTS_SCOPE: "made-up-scope",
  });
}

export function expectGrantsVolumesAndMounts(stdout: string): void {
  const pod = podOf(stdout);
  const container = pod.containers[0]!;

  expect(pod.volumes).toContainEqual({
    name: "grants",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "https://keycloak.example/realms/platform",
            expirationSeconds: 600,
            path: "token",
          },
        },
      ],
    },
  });
  expect(pod.volumes).toContainEqual({
    name: "grants-ca",
    configMap: {
      name: "made-up-grants-ca",
      items: [{ key: "ca.pem", path: "ca.pem" }],
    },
  });
  expect(pod.volumes).toContainEqual({
    name: "grants-realm-ca",
    configMap: {
      name: "kore-local-ca",
      items: [{ key: "ca.crt", path: "ca.crt" }],
    },
  });
  expect(container.volumeMounts).toContainEqual({
    name: "grants",
    mountPath: "/var/run/secrets/grants",
    readOnly: true,
  });
  expect(container.volumeMounts).toContainEqual({
    name: "grants-ca",
    mountPath: "/var/run/secrets/grants-ca",
    readOnly: true,
  });
  expect(container.volumeMounts).toContainEqual({
    name: "grants-realm-ca",
    mountPath: "/var/run/secrets/grants-realm-ca",
    readOnly: true,
  });
}

const helmForTheServiceOnly: Runner = {
  async run(command, args, options) {
    if (!args.some((argument) => argument.endsWith(chart))) {
      return { stdout: "", stderr: "", code: 0 };
    }
    const output = await run(command, [...args], { cwd: options?.cwd });
    return { ...output, code: 0 };
  },
};

export const helmWithoutServiceImage: Runner = {
  run(command, args, options) {
    return helmForTheServiceOnly.run(
      command,
      [...args, "--set-string", "service.image="],
      options,
    );
  },
};

export async function renderedFiles(
  repository: Repository,
  runner: Runner = helmForTheServiceOnly,
): Promise<string[]> {
  const output = await mkdtemp(join(tmpdir(), "kore-render-service-"));
  try {
    await platformRender(repository, runner, output, {
      offline: true,
    });
    return await readdir(output);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}
