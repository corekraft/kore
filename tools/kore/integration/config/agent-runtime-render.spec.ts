import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { helmUpgradeArgs, platformRender } from "../../src/platform/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  component,
  withoutService,
  withService,
} from "./agent-runtime-component-support.js";

const run = promisify(execFile);
const release = "kore-agent-runtime";
const chart = "apps/agent-runtime/charts/workload";
const refusal =
  /Set image\.digest to .* keep the flag agent-runtime-service off/;

const helmForTheServiceOnly: Runner = {
  async run(command, args, options) {
    if (!args.some((argument) => argument.endsWith(chart))) {
      return { stdout: "", stderr: "", code: 0 };
    }
    const output = await run(command, [...args], { cwd: options?.cwd });
    return { ...output, code: 0 };
  },
};

const helmWithoutServiceImage: Runner = {
  run(command, args, options) {
    return helmForTheServiceOnly.run(
      command,
      [...args, "--set-string", "service.image="],
      options,
    );
  },
};

interface Pod {
  containers: {
    env: { name: string; value?: string }[];
    volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
  }[];
  volumes: unknown[];
}

interface Manifest {
  kind: string;
  spec?: { template: { spec: Pod } };
}

interface NetworkPolicy {
  kind: string;
  spec: { egress: unknown[] };
}

async function chartRender(...args: string[]): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    release,
    join(await findRoot(), chart),
    ...args,
  ]);
  return stdout;
}

function podOf(stdout: string): Pod {
  const deployment = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .find((manifest) => manifest?.kind === "Deployment")!;
  return deployment.spec!.template.spec;
}

async function renderedFiles(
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

test.each(["local", "nonprod", "prod", "vps", "managed-example"])(
  "platform render of %s succeeds with the flag of the service off, and writes no file for it",
  async (environment) => {
    const files = await renderedFiles(
      withoutService(await loadRepository(environment)),
    );

    expect(files).not.toContain(`${release}.yaml`);
    expect(files.length).toBeGreaterThan(0);
  },
);

test("platform render refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));

  await expect(
    renderedFiles(repository, helmWithoutServiceImage),
  ).rejects.toThrow(refusal);
});

test("the install of platform up refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const service = component(repository, release);
  const install = helmUpgradeArgs(repository, service);
  const values = install
    .slice(install.indexOf("--timeout") + 2)
    .filter((argument) => argument !== "--rollback-on-failure");

  await expect(
    run(
      "helm",
      withAbsoluteChart(repository, service, [
        "template",
        service.name,
        install[3]!,
        "--namespace",
        service.namespace,
        ...values,
        "--set-string",
        "service.image=",
      ]),
      { cwd: repository.root },
    ),
  ).rejects.toThrow(refusal);
});

test("with no grants value, the render names no grants part", async () => {
  expect(await chartRender()).not.toContain("grants");
});

test("with the Grants client id, realm token address and token audience set, the pod holds the Grants volume, its mount and the Grants environment values", async () => {
  const pod = podOf(
    await chartRender(
      "--set-string",
      "grants.baseUrl=https://grants.made-up.example.invalid",
      "--set-string",
      "grants.caConfigMap=made-up-grants-ca",
      "--set-string",
      "grants.caKey=ca.pem",
      "--set-string",
      "grants.clientId=made-up-client",
      "--set-string",
      "grants.realmCaConfigMap=made-up-realm-ca",
      "--set-string",
      "grants.realmCaKey=realm-ca.pem",
      "--set-string",
      "grants.realmTokenUrl=https://realm.made-up.example.invalid/token",
      "--set-string",
      "grants.scope=made-up-scope",
      "--set-string",
      "grants.tokenAudience=made-up-audience",
    ),
  );
  const container = pod.containers[0]!;
  const environment = Object.fromEntries(
    container.env.map((entry) => [entry.name, entry.value]),
  );

  expect(pod.volumes).toContainEqual({
    name: "grants",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "made-up-audience",
            expirationSeconds: 600,
            path: "token",
          },
        },
      ],
    },
  });
  expect(container.volumeMounts).toContainEqual({
    name: "grants",
    mountPath: "/var/run/secrets/grants",
    readOnly: true,
  });
  expect(environment).toMatchObject({
    AGENTRUNTIME_GRANTS_BASEURL: "https://grants.made-up.example.invalid",
    AGENTRUNTIME_GRANTS_CAFILE: "/var/run/secrets/grants-ca/ca.pem",
    AGENTRUNTIME_GRANTS_CLIENTID: "made-up-client",
    AGENTRUNTIME_GRANTS_REALMCAFILE:
      "/var/run/secrets/grants-realm-ca/realm-ca.pem",
    AGENTRUNTIME_GRANTS_REALMTOKENURL:
      "https://realm.made-up.example.invalid/token",
    AGENTRUNTIME_GRANTS_TOKENFILE: "/var/run/secrets/grants/token",
    AGENTRUNTIME_GRANTS_SCOPE: "made-up-scope",
  });
});

function setStrings(...pairs: string[]): string[] {
  return pairs.flatMap((pair) => ["--set-string", pair]);
}

const grantsCaValues = [
  "grants.caConfigMap=made-up-grants-ca",
  "grants.caKey=ca.pem",
  "grants.realmCaConfigMap=made-up-realm-ca",
  "grants.realmCaKey=realm-ca.pem",
];

const grantsClientValues = [
  "grants.clientId=made-up-client",
  "grants.realmTokenUrl=https://realm.made-up.example.invalid/token",
  "grants.tokenAudience=made-up-audience",
];

test("refuses a Grants base address with no Grants CA ConfigMap name, and names grants.caConfigMap", async () => {
  await expect(
    chartRender(
      ...setStrings(
        "grants.baseUrl=https://grants.made-up.example.invalid",
        "grants.caKey=ca.pem",
        "grants.realmCaConfigMap=made-up-realm-ca",
        "grants.realmCaKey=realm-ca.pem",
      ),
    ),
  ).rejects.toThrow("grants.caConfigMap");
});

test("refuses a Grants client id with no realm CA ConfigMap name, and names grants.realmCaConfigMap", async () => {
  await expect(
    chartRender(
      ...setStrings(
        "grants.caConfigMap=made-up-grants-ca",
        "grants.caKey=ca.pem",
        "grants.realmCaKey=realm-ca.pem",
        ...grantsClientValues,
      ),
    ),
  ).rejects.toThrow("grants.realmCaConfigMap");
});

test("refuses a Grants CA ConfigMap name with no CA key, and names grants.caKey", async () => {
  await expect(
    chartRender(
      ...setStrings(
        "grants.caConfigMap=made-up-grants-ca",
        "grants.realmCaConfigMap=made-up-realm-ca",
        "grants.realmCaKey=realm-ca.pem",
      ),
    ),
  ).rejects.toThrow("grants.caKey");
});

test("refuses a Grants realm CA ConfigMap name with no realm CA key, and names grants.realmCaKey", async () => {
  await expect(
    chartRender(
      ...setStrings(
        "grants.caConfigMap=made-up-grants-ca",
        "grants.caKey=ca.pem",
        "grants.realmCaConfigMap=made-up-realm-ca",
      ),
    ),
  ).rejects.toThrow("grants.realmCaKey");
});

test("refuses a Grants egress rule with a namespace and a port but no pod label, and names grants.grantsEgress", async () => {
  await expect(
    chartRender(
      ...setStrings(
        ...grantsCaValues,
        "grants.grantsEgress.namespace=made-up-grants-ns",
        "grants.grantsEgress.podPort=8443",
      ),
    ),
  ).rejects.toThrow("grants.grantsEgress has a value");
});

test("refuses a Grants base address that does not start with https, and names the value", async () => {
  await expect(
    chartRender(
      ...setStrings(
        ...grantsCaValues,
        "grants.baseUrl=http://grants.made-up.example.invalid",
      ),
    ),
  ).rejects.toThrow("grants.baseUrl is http://grants.made-up.example.invalid");
});

test("refuses a realm token address that does not start with https, and names the value", async () => {
  await expect(
    chartRender(
      ...setStrings(
        ...grantsCaValues,
        "grants.clientId=made-up-client",
        "grants.realmTokenUrl=http://realm.made-up.example.invalid/token",
        "grants.tokenAudience=made-up-audience",
      ),
    ),
  ).rejects.toThrow(
    "grants.realmTokenUrl is http://realm.made-up.example.invalid/token",
  );
});

test("with both Grants CA ConfigMaps and both Grants egress rules set, the pod mounts the CA files read only and the network policy admits both pod ports", async () => {
  const stdout = await chartRender(
    ...setStrings(
      ...grantsCaValues,
      ...grantsClientValues,
      "grants.grantsEgress.namespace=made-up-grants-ns",
      "grants.grantsEgress.podLabel=made-up-grants",
      "grants.grantsEgress.podPort=8443",
      "grants.realmEgress.namespace=made-up-realm-ns",
      "grants.realmEgress.podLabel=made-up-realm",
      "grants.realmEgress.podPort=8444",
    ),
  );
  const pod = podOf(stdout);
  const container = pod.containers[0]!;
  const environment = Object.fromEntries(
    container.env.map((entry) => [entry.name, entry.value]),
  );
  const policy = parseAllDocuments(stdout)
    .map((document) => document.toJS() as NetworkPolicy | null)
    .find((manifest) => manifest?.kind === "NetworkPolicy")!;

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
      name: "made-up-realm-ca",
      items: [{ key: "realm-ca.pem", path: "realm-ca.pem" }],
    },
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
  expect(environment).toMatchObject({
    AGENTRUNTIME_GRANTS_CAFILE: "/var/run/secrets/grants-ca/ca.pem",
    AGENTRUNTIME_GRANTS_REALMCAFILE:
      "/var/run/secrets/grants-realm-ca/realm-ca.pem",
  });
  expect(policy.spec.egress).toContainEqual({
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": "made-up-grants-ns" },
        },
        podSelector: {
          matchLabels: { "app.kubernetes.io/name": "made-up-grants" },
        },
      },
    ],
    ports: [
      { protocol: "TCP", port: 8443 },
      { protocol: "TCP", port: 15008 },
    ],
  });
  expect(policy.spec.egress).toContainEqual({
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": "made-up-realm-ns" },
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
  });
});
