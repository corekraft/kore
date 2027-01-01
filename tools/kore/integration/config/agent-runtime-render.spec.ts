import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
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
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const release = "kore-agent-runtime";
const chart = "apps/agent-runtime/charts/workload";
const refusal =
  /Set image\.digest to .* keep the flag agent-runtime-service off/;
const golden =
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

async function chartRender(...args: string[]): Promise<string> {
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

function podOf(stdout: string): Pod {
  const deployment = parseAllDocuments(stdout)
    .map(
      (document) => document.toJS() as { kind: string; spec?: unknown } | null,
    )
    .find((manifest) => manifest?.kind === "Deployment") as {
    spec: { template: { spec: Pod } };
  };
  return deployment.spec.template.spec;
}

function egressOf(stdout: string): unknown[] {
  const policy = parseAllDocuments(stdout)
    .map((document) => document.toJS() as NetworkPolicy | null)
    .find((manifest) => manifest?.kind === "NetworkPolicy")!;
  return policy.spec.egress;
}

function setStrings(...pairs: [string, string][]): string[] {
  return pairs.flatMap(([name, value]) => ["--set-string", `${name}=${value}`]);
}

const grantsValues: [string, string][] = [
  ["grants.baseUrl", "https://grants.made-up.example.invalid"],
  ["grants.caConfigMap", "made-up-grants-ca"],
  ["grants.caKey", "ca.pem"],
  ["grants.clientId", "made-up-client"],
  ["grants.realmCaConfigMap", "kore-local-ca"],
  ["grants.realmCaKey", "ca.crt"],
  ["grants.realmTokenUrl", "https://realm.made-up.example.invalid/token"],
  ["grants.scope", "made-up-scope"],
  ["grants.tokenAudience", "grants"],
  ["grants.grantsEgress.namespace", "made-up-grants-ns"],
  ["grants.grantsEgress.podLabel", "made-up-grants"],
  ["grants.grantsEgress.podPort", "9443"],
  ["grants.realmEgress.namespace", "made-up-realm-ns"],
  ["grants.realmEgress.podLabel", "made-up-realm"],
  ["grants.realmEgress.podPort", "8444"],
];

function grantsOn(...pairs: [string, string][]): string[] {
  return [
    "--set",
    "features.agent-runtime-grants=true",
    ...setStrings(...pairs),
  ];
}

const grantsEgressRule = {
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

const realmEgressRule = {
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

function expectGrantsEnvironment(stdout: string): void {
  const container = podOf(stdout).containers[0]!;
  const environment = Object.fromEntries(
    container.env.map((entry) => [entry.name, entry.value]),
  );

  expect(environment).toMatchObject({
    AGENTRUNTIME_GRANTS_BASEURL: "https://grants.made-up.example.invalid",
    AGENTRUNTIME_GRANTS_CAFILE: "/var/run/secrets/grants-ca/ca.pem",
    AGENTRUNTIME_GRANTS_CLIENTID: "made-up-client",
    AGENTRUNTIME_GRANTS_REALMTOKENURL:
      "https://realm.made-up.example.invalid/token",
    AGENTRUNTIME_GRANTS_REALMCAFILE: "/var/run/secrets/grants-realm-ca/ca.crt",
    AGENTRUNTIME_GRANTS_TOKENFILE: "/var/run/secrets/grants/token",
    AGENTRUNTIME_GRANTS_SCOPE: "made-up-scope",
  });
}

function expectGrantsVolumesAndMounts(stdout: string): void {
  const pod = podOf(stdout);
  const container = pod.containers[0]!;

  expect(pod.volumes).toContainEqual({
    name: "grants",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "grants",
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

const helmWithoutServiceImage: Runner = {
  run(command, args, options) {
    return helmForTheServiceOnly.run(
      command,
      [...args, "--set-string", "service.image="],
      options,
    );
  },
};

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

test("with the flag agent-runtime-grants off, the chart renders main byte for byte, also with every Grants value set", async () => {
  const expected = (
    await readFile(join(await findRoot(), golden), "utf8")
  ).trimEnd();
  expect(withoutSourceHeaders(await chartRender()).trimEnd()).toBe(expected);
  const off = await chartRender(
    "--set",
    "features.agent-runtime-grants=false",
    ...setStrings(...grantsValues),
  );
  expect(withoutSourceHeaders(off).trimEnd()).toBe(expected);
});

test("with the flag on and every Grants value set, the pod gets the Grants env, mounts and projected token, and the network policy adds only the realm and Grants rules", async () => {
  const stdout = await chartRender(...grantsOn(...grantsValues));

  expectGrantsEnvironment(stdout);
  expectGrantsVolumesAndMounts(stdout);

  const base = egressOf(
    await chartRender("--set", "features.agent-runtime-grants=false"),
  );
  expect(egressOf(stdout)).toEqual([
    ...base,
    grantsEgressRule,
    realmEgressRule,
  ]);
});

test.each(grantsValues.map(([name]) => name))(
  "with the flag on and no %s, the render fails and names that value",
  async (missing) => {
    const present = grantsValues.filter(([name]) => name !== missing);

    await expect(chartRender(...grantsOn(...present))).rejects.toThrow(missing);
  },
);
