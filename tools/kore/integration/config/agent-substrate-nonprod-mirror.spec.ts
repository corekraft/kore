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

test("with agent substrate on, nonprod names a mirrored copy of each approved image that is not exempt", async () => {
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
