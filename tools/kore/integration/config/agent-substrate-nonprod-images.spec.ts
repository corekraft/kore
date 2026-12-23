import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { imageListErrors, loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);
const mirror = "ghcr.io/corekraft/kore/mirror/";
const own = "ghcr.io/corekraft/agent-runtime";
const byDigest = "@sha256:[0-9a-f]{64}$";
const releases = [
  "kore-agent-substrate-pools",
  "kore-agent-substrate-signer",
  "kore-agent-substrate",
];

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
}

async function nonprodWithSubstrate() {
  const repository = await loadRepository("nonprod");
  const { environment } = repository;
  return {
    ...repository,
    environment: {
      ...environment,
      features: { ...environment.features, "agent-substrate": true },
    },
  };
}

async function rendered(
  name: string,
  ...extra: string[]
): Promise<Manifest[]> {
  const repository = await nonprodWithSubstrate();
  const component = repository.catalog.components.find((c) => c.name === name);
  if (!component) {
    throw new Error(
      `No component named ${name}. Add it to infra/catalog/components.yaml.`,
    );
  }
  const { stdout } = await run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      [...helmTemplateArgs(repository, component), ...extra],
    ),
    { cwd: repository.root, maxBuffer: 32 * 1024 * 1024 },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function images(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(images);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    /image$/i.test(key) && typeof child === "string" ? [child] : images(child),
  );
}

test("on nonprod the setup holds the actor template of the sandbox image, named by digest", async () => {
  const setup = (await rendered("kore-agent-substrate")).find(
    (manifest) =>
      manifest.kind === "ConfigMap" &&
      manifest.metadata.name === "substrate-setup",
  );
  const template = JSON.parse(setup?.data?.["actor-template.json"] ?? "null") as {
    containers: { image: string }[];
  } | null;

  expect(template?.containers[0]?.image).toMatch(
    new RegExp(`^${own}/agent-sandbox${byDigest}`),
  );
});

test("with the setup account as bootstrap owner, the setup Job of nonprod runs the service image", async () => {
  const owner =
    "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup";
  const jobs = (
    await rendered(
      "kore-agent-substrate",
      "--set-json",
      `apiServer.bootstrapOwners=["${owner}"]`,
    )
  ).filter((manifest) => manifest.kind === "Job");

  expect(images(jobs)).toContainEqual(
    expect.stringMatching(new RegExp(`^${own}/service${byDigest}`)),
  );
});

test.each(releases)(
  "on nonprod every image of %s that is not ours comes from the mirror",
  async (release) => {
    const found = images(await rendered(release));

    expect(found.length).toBeGreaterThan(0);
    expect(
      found.filter(
        (image) => !image.startsWith(mirror) && !image.startsWith(`${own}/`),
      ),
    ).toEqual([]);
  },
);

test("nonprod with agent substrate on names a mirrored image for each approved image", async () => {
  expect(await imageListErrors(await nonprodWithSubstrate())).toEqual([]);
});

test("refuses agent substrate on nonprod when the database image has no mirrored copy", async () => {
  const repository = await nonprodWithSubstrate();
  const { environment } = repository;

  const errors = await imageListErrors({
    ...repository,
    environment: {
      ...environment,
      componentValues: {
        ...environment.componentValues,
        "kore-agent-substrate": [],
      },
    },
  });

  expect(errors).toContain(
    "substrate-database: no managed rewrite to ghcr.io/corekraft/kore/mirror/substrate-database; add it to the environment's mirror overlay or record why it is exempt",
  );
});
