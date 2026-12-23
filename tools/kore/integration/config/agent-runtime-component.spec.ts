import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  enabledComponents,
  findRoot,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";
import {
  component,
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

const flag = "agent-runtime-service";
const release = "kore-agent-runtime";
const image = "ghcr.io/corekraft/kore/agent-runtime/service";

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
      /Set image\.digest in infra\/environments\/<environment>\/values\/agent-runtime\.yaml .* keep the flag agent-runtime-service off/,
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
    { glob: "ghcr.io/corekraft/kore/agent-runtime/**" },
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
