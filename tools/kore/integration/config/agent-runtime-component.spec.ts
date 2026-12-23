import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  enabledComponents,
  findRoot,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";
import { keycloakHostname } from "../../src/config/platform-domain.js";
import {
  component,
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

const flag = "agent-runtime-service";
const release = "kore-agent-runtime";

async function repositoryFile(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function publishedNamespace(): Promise<string> {
  const workflow = parse(
    await repositoryFile(".github/workflows/agent-runtime-images.yml"),
  ) as { jobs: { images: { with: { "image-namespace": string } } } };
  return `ghcr.io/${workflow.jobs.images.with["image-namespace"]}`;
}

const declared = JSON.parse(
  await repositoryFile("apps/agent-runtime/images.json"),
) as { name: string }[];
const image = `${await publishedNamespace()}/${declared[0]!.name}`;

interface Policy {
  metadata: { name: string };
  spec: {
    mode: string;
    images: { glob: string }[];
    authorities: { keyless: { identities: { subject: string }[] } }[];
  };
}

async function environments(): Promise<string[]> {
  const entries = await readdir(join(await findRoot(), "infra/environments"), {
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
}

test.each(await environments())(
  "the flag is off in %s, which then installs no service and renders no signature policy for it",
  async (environment) => {
    const repository = await loadRepository(environment);
    const { [flag]: value, ...others } = repository.environment.features!;
    const absent = {
      ...repository,
      environment: { ...repository.environment, features: others },
    };

    expect(value).toBe(false);
    expect(enabledComponents(repository).map(({ name }) => name)).not.toContain(
      release,
    );
    expect(await rendered(repository, "kore-image-policy")).toEqual(
      await rendered(absent, "kore-image-policy"),
    );
  },
);

test("with the flag on, nonprod installs the chart into its own namespace, with the image by digest", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const manifests = await rendered(
    repository,
    release,
    "--set-string",
    `image.digest=${digest}`,
  );
  const deployment = manifests.find(({ kind }) => kind === "Deployment") as {
    spec: { template: { spec: { containers: { image: string }[] } } };
  };

  expect(component(repository, release).namespace).toBe(
    "agent-runtime--nonprod",
  );
  expect(enabledComponents(repository).map(({ name }) => name)).toContain(
    release,
  );
  expect(deployment.spec.template.spec.containers.map((c) => c.image)).toEqual([
    `${image}@${digest}`,
  ]);
});

test.each(["", "latest", "sha256:abc"])(
  "the render refuses the enabled service with the image digest %j",
  async (value) => {
    const repository = withService(await loadRepository("nonprod"));

    await expect(
      rendered(repository, release, "--set-string", `image.digest=${value}`),
    ).rejects.toThrow(
      /Set image\.digest to .* in the values file that componentValues lists for kore-agent-runtime .* keep the flag agent-runtime-service off/,
    );
  },
);

test("admission refuses an image digest with no signature of the app image workflow in that namespace", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const trust = repository.imageTrustValues!.trust as { appSubjects: string[] };

  const policy = (await rendered(repository, "kore-image-policy")).find(
    (manifest) => manifest.metadata.name === "kore-app-agent-runtime",
  ) as unknown as Policy;

  expect(repository.environment.imageInventory).toBe("enforce");
  expect(policy.spec.mode).toBe("enforce");
  expect(policy.spec.images).toEqual([
    { glob: `${await publishedNamespace()}/**` },
  ]);
  expect(
    policy.spec.authorities.flatMap((authority) =>
      authority.keyless.identities.map(({ subject }) => subject),
    ),
  ).toEqual(trust.appSubjects);
});

test("on nonprod the service reads the declared flag file and checks the tokens of the realm platform", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const manifests = (await rendered(
    repository,
    release,
    "--set-string",
    `image.digest=${digest}`,
  )) as unknown as {
    kind: string;
    metadata: { name: string };
    data?: Record<string, string>;
    spec?: {
      template: {
        spec: {
          containers: { env: { name: string; value?: string }[] }[];
        };
      };
    };
  }[];
  const flags = manifests.find(
    ({ kind, metadata }) =>
      kind === "ConfigMap" && metadata.name === "agent-runtime-flags",
  );
  const environment = manifests.find(({ kind }) => kind === "Deployment")!.spec!
    .template.spec.containers[0]!.env;

  expect(JSON.parse(flags?.data?.["flags.json"] ?? "{}")).toEqual(
    JSON.parse(
      await repositoryFile(
        "infra/environments/nonprod/flags/agent-runtime.json",
      ),
    ),
  );
  expect(environment).toEqual(
    expect.arrayContaining([
      {
        name: "AGENTRUNTIME_CALLERTOKENS_ISSUER",
        value: `https://${keycloakHostname(repository.environment)}/realms/platform`,
      },
      {
        name: "AGENTRUNTIME_CALLERTOKENS_JWKSETURI",
        value:
          "http://keycloak-service.keycloak.svc:8080/realms/platform/protocol/openid-connect/certs",
      },
    ]),
  );
});

test("the signature policy exists before the service starts", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const order = enabledComponents(repository).map(({ name }) => name);

  expect(order.indexOf("kore-image-policy")).toBeLessThan(
    order.indexOf(release),
  );
});

async function nonprodWithService(substrate: boolean) {
  const repository = withService(await loadRepository("nonprod"));
  const { environment } = repository;
  return {
    ...repository,
    environment: {
      ...environment,
      features: { ...environment.features, "agent-substrate": substrate },
    },
  };
}

test("platform up installs the service after agent substrate, whose setup it reads at install", async () => {
  const repository = await nonprodWithService(true);
  const order = enabledComponents(repository).map(({ name }) => name);

  expect(component(repository, release).dependencies).toContain(
    "kore-agent-substrate",
  );
  expect(order.indexOf("kore-agent-substrate")).toBeGreaterThan(-1);
  expect(order.indexOf("kore-agent-substrate")).toBeLessThan(
    order.indexOf(release),
  );
});

test("refuses the service where agent substrate is off", async () => {
  await expect(
    validateRepository(await nonprodWithService(false)),
  ).rejects.toThrow(
    "kore-agent-runtime: depends on kore-agent-substrate, which feature agent-substrate gates off",
  );
});

test("the chart says that only kore platform up installs it", async () => {
  const chart = parse(
    await repositoryFile("apps/agent-runtime/charts/workload/Chart.yaml"),
  ) as { description?: string };

  expect(chart.description).toContain("Install it with kore platform up only.");
});

test.each(["local", "vps", "managed-example", "prod"])(
  "refuses the flag turned on in %s, because it applies to nonprod only",
  async (environment) => {
    const repository = withService(await loadRepository(environment));

    await expect(validateRepository(repository)).rejects.toThrow(
      new RegExp(
        `flag ${flag} is on in the ${environment} overlay but .* marks it not applicable`,
      ),
    );
  },
);
