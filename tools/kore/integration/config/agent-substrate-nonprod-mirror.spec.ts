import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { imageListErrors, loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);
const mirror = "ghcr.io/corekraft/kore/mirror";
const releases = [
  "kore-agent-substrate-pools",
  "kore-agent-substrate-signer",
  "kore-agent-substrate",
];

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

const setupJobListed = [
  "--set",
  "apiServer.bootstrapOwners={system:serviceaccount:agent-runtime-substrate-setup:substrate-setup}",
  "--set",
  `setup.image=ghcr.io/corekraft/agent-runtime/service@sha256:${"b".repeat(64)}`,
];

async function renderedImages(
  name: string,
  ...args: string[]
): Promise<string[]> {
  const repository = await nonprodWithSubstrate();
  const component = repository.catalog.components.find((c) => c.name === name);
  if (!component) {
    throw new Error(
      `No component named ${name}. Add it to infra/catalog/components.yaml.`,
    );
  }
  const { stdout } = await run(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      ...args,
    ],
    { cwd: repository.root, maxBuffer: 32 * 1024 * 1024 },
  );
  return images(
    parseAllDocuments(stdout).map((document) => document.toJS() as unknown),
  );
}

test.each(releases)(
  "with agent substrate on, every image of %s on nonprod comes from the mirror",
  async (release) => {
    const found = await renderedImages(release);

    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((image) => !image.startsWith(`${mirror}/`))).toEqual(
      [],
    );
  },
);

test("with agent substrate on, the sandbox workers take their image from the mirror", async () => {
  expect(await renderedImages("kore-agent-substrate")).toContainEqual(
    expect.stringMatching(
      /^ghcr\.io\/corekraft\/kore\/mirror\/substrate-ateworker-gvisor:/,
    ),
  );
});

test("with the setup job listed, it takes its script image from the mirror, under the approved entry with the same digest", async () => {
  const found = await renderedImages("kore-agent-substrate", ...setupJobListed);

  expect(found).toContainEqual(
    expect.stringMatching(
      /^ghcr\.io\/corekraft\/kore\/mirror\/substrate-pools-node:nonroot@sha256:/,
    ),
  );
  expect(found.filter((image) => image.startsWith("gcr.io/"))).toEqual([]);
});

test("with agent substrate on, no image of the sandbox workers is exempt from the mirror", async () => {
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
    `substrate-ateworker-gvisor: no managed rewrite to ${mirror}/substrate-ateworker-gvisor; add it to the environment's mirror overlay or record why it is exempt`,
  );
});

test("with agent substrate on, nonprod names a mirrored copy of each approved image that is not exempt", async () => {
  expect(await imageListErrors(await nonprodWithSubstrate())).toEqual([]);
});

test("with agent substrate on, the nonprod substrate values name the mirror of the service setup job and the sandbox", async () => {
  const { root } = await loadRepository("nonprod");
  const file = parse(
    await readFile(
      join(
        root,
        "infra/environments/nonprod/values/mirror/agent-substrate.yaml",
      ),
      "utf8",
    ),
  ) as { setup?: { mirror?: string }; sandbox?: { mirror?: string } };

  expect(file.setup?.mirror).toBe(`${mirror}/agent-runtime-service`);
  expect(file.sandbox?.mirror).toBe(`${mirror}/agent-runtime-agent-sandbox`);
});

test("with agent substrate on and no mirror of the agent-runtime images, nonprod names each one as having no rewrite", async () => {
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

  for (const name of ["agent-runtime-service", "agent-runtime-agent-sandbox"]) {
    expect(errors).toContain(
      `${name}: no managed rewrite to ${mirror}/${name}; add it to the environment's mirror overlay or record why it is exempt`,
    );
  }
});

test("with agent substrate on, refuses nonprod that names no mirrored copy of an image", async () => {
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
    `substrate-ateapi: no managed rewrite to ${mirror}/substrate-ateapi; add it to the environment's mirror overlay or record why it is exempt`,
  );
});

test("nonprod rewrites only the images that the chart of agent substrate declares", async () => {
  const { root } = await loadRepository("nonprod");
  const imageKeys = async (path: string) => {
    const file = parse(await readFile(join(root, path), "utf8")) as {
      images: Record<string, unknown>;
    };
    return Object.keys(file.images);
  };
  const declared = await imageKeys(
    "infra/charts/platform-substrate/values.yaml",
  );

  const rewritten = await imageKeys(
    "infra/environments/nonprod/values/mirror/agent-substrate.yaml",
  );

  expect(rewritten.filter((key) => !declared.includes(key))).toEqual([]);
});

test("with agent substrate off, nonprod reads no substrate mirror file", async () => {
  expect(await imageListErrors(await loadRepository("nonprod"))).toEqual([]);
});
