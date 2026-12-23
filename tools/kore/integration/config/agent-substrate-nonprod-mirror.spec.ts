import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  approvedImageList,
  imageListErrors,
  loadRepository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);
const mirror = "ghcr.io/corekraft/kore/mirror";
const parts = [
  "substrate-ateapi",
  "substrate-atecontroller",
  "substrate-atelet",
  "substrate-atenet",
  "substrate-ateworker-gvisor",
  "substrate-database",
  "substrate-envoy-dataplane",
  "substrate-golden-store",
  "substrate-objectstore-plugin",
  "substrate-podcertcontroller",
  "substrate-pools-node",
];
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

async function renderedImages(name: string): Promise<string[]> {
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
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, maxBuffer: 32 * 1024 * 1024 },
  );
  return images(
    parseAllDocuments(stdout).map((document) => document.toJS() as unknown),
  );
}

test("the release copies each image of Agent Substrate to the mirror", async () => {
  const approved = approvedImageList(await loadRepository("nonprod"))
    .map((entry) => entry.name)
    .filter((name) => name.startsWith("substrate-"));

  expect(approved.sort()).toEqual(parts);
});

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

test("with agent substrate on, nonprod names a mirrored copy of each approved image", async () => {
  expect(await imageListErrors(await nonprodWithSubstrate())).toEqual([]);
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

test("with agent substrate off, nonprod reads no substrate mirror file", async () => {
  expect(await imageListErrors(await loadRepository("nonprod"))).toEqual([]);
});
