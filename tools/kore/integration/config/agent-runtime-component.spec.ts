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
import { loadRecovery } from "../../src/ops/index.js";
import {
  component,
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

const flag = "agent-runtime-service";
const release = "kore-agent-runtime";
const callerNamespace = /"kubernetes\.io\/metadata\.name":"agent-runtime(--[a-z]+)?"/g;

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
    const policies = await rendered(repository, "kore-image-policy");
    expect(policies.map(({ metadata }) => metadata.name)).not.toContain(
      "kore-app-agent-runtime",
    );
    expect(policies).toEqual(await rendered(absent, "kore-image-policy"));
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

test("the policy names our image and the signer that must sign it", async () => {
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

test("the signature policy exists before the service starts", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const order = enabledComponents(repository).map(({ name }) => name);

  expect(order.indexOf("kore-image-policy")).toBeLessThan(
    order.indexOf(release),
  );
});

test("the issuer of the service certificate exists before the service starts", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const order = enabledComponents(repository).map(({ name }) => name);

  expect(component(repository, release).dependencies).toContain(
    "kore-local-tls",
  );
  expect(order.indexOf("kore-local-tls")).toBeGreaterThan(-1);
  expect(order.indexOf("kore-local-tls")).toBeLessThan(order.indexOf(release));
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

test("platform up installs the service after agent substrate", async () => {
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

test("agent substrate takes calls from the namespace that the service installs into", async () => {
  const repository = await nonprodWithService(true);
  const { namespace } = component(repository, release);

  const callers = (await rendered(repository, "kore-agent-substrate"))
    .filter(({ kind }) => kind === "NetworkPolicy")
    .flatMap((policy) => JSON.stringify(policy.spec).match(callerNamespace))
    .filter((match) => match !== null);

  expect(new Set(callers)).toEqual(
    new Set([`"kubernetes.io/metadata.name":"${namespace}"`]),
  );
});

test("the recovery of the records on kore-nonprod says that no backup covers the claim and who takes it over", async () => {
  const objective = (await loadRecovery(await findRoot())).find(
    ({ components, environment }) =>
      environment === "managed" && components.includes(release),
  );

  expect(objective).toMatchObject({ protection: "rebuild", rpoMinutes: null });
  expect(objective?.reason).toMatch(
    /No backup covers the claim\..*new install with the same release name and namespace takes it over.*only a person deletes it/,
  );
});

test("the recovery of the records on kore-nonprod points to the section that has the steps after a loss", async () => {
  const objective = (await loadRecovery(await findRoot())).find(
    ({ components, environment }) =>
      environment === "managed" && components.includes(release),
  );
  const trigger = JSON.stringify(objective?.schedule);

  expect(trigger).toContain("the section No backup covers the records");
  expect(trigger).not.toContain("kubectl");
  const record = /docs\/[^)"]+\.md/.exec(trigger)?.[0] ?? "no record named";
  expect(await repositoryFile(record)).toContain(
    "### No backup covers the records",
  );
});

test("refuses the service where agent substrate is off", async () => {
  await expect(
    validateRepository(await nonprodWithService(false)),
  ).rejects.toThrow(
    "kore-agent-runtime: depends on kore-agent-substrate, which feature agent-substrate gates off",
  );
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
