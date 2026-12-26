import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { classifyImage, platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const flagsTurnedOn = ["agent-runtime-service", "agent-substrate"];

const componentsTurnedOn = [
  "kore-agent-substrate-crds",
  "kore-agent-substrate-pools",
  "kore-agent-substrate-signer",
  "kore-agent-substrate",
  "kore-image-policy",
  "kore-agent-runtime",
];

const sandboxFixture = {
  sandbox: {
    image:
      "ghcr.io/corekraft/kore/mirror/agent-runtime-agent-sandbox@sha256:49c25ddfa9bbc3a6c679a197b87a7b02f42fb3ecd36874226b0e8d30bdd28f3d",
    mirror: "ghcr.io/corekraft/kore/mirror/agent-runtime-agent-sandbox",
  },
};

function withFlagsOn(repository: Repository, fixture: string): Repository {
  const features = Object.fromEntries(
    flagsTurnedOn.map((flag) => [flag, true]),
  );
  const componentValues = { ...repository.environment.componentValues };
  componentValues["kore-agent-substrate"] = [
    ...(componentValues["kore-agent-substrate"] ?? []),
    fixture,
  ];
  const components = repository.catalog.components
    .filter(({ name }) => componentsTurnedOn.includes(name))
    .map((component) => ({ ...component, dependencies: [] }));
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
      componentValues,
    },
    catalog: { ...repository.catalog, components },
  };
}

function imagesIn(node: unknown): string[] {
  if (Array.isArray(node)) {
    return node.flatMap(imagesIn);
  }
  if (node === null || typeof node !== "object") {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    key === "image" && typeof value === "string" ? [value] : imagesIn(value),
  );
}

async function renderedImages(repository: Repository): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), "kore-nonprod-images-"));
  try {
    await platformRender(repository, new ProcessRunner(), directory, {
      offline: true,
    });
    const images: string[] = [];
    for (const file of await readdir(directory)) {
      const text = await readFile(join(directory, file), "utf8");
      for (const document of parseAllDocuments(text)) {
        images.push(...imagesIn(document.toJS()));
      }
    }
    return images;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const renderTimeout = 900_000;

let repository: Repository;
let images: string[];
let fixtureDirectory: string;

beforeAll(async () => {
  fixtureDirectory = await mkdtemp(join(tmpdir(), "kore-nonprod-sandbox-"));
  const fixture = join(fixtureDirectory, "sandbox.json");
  await writeFile(fixture, JSON.stringify(sandboxFixture));
  repository = withFlagsOn(await loadRepository("nonprod"), fixture);
  images = await renderedImages(repository);
}, renderTimeout);

afterAll(async () => {
  await rm(fixtureDirectory, { recursive: true, force: true });
});

test("every image of the nonprod components that the agent-runtime service and Substrate flags turn on is one that enforce accepts", () => {
  assert.ok(images.length > 0, "the components name at least one image");
  const refused = images
    .map((image) => ({
      image,
      classification: classifyImage(repository, image),
    }))
    .filter(({ classification }) => classification !== "internal-digest");
  assert.deepEqual(
    refused,
    [],
    "each image must classify as internal-digest, the only class enforce accepts",
  );
});

test("the service pod of nonprod pulls its image from the platform mirror", () => {
  const mirror = `${repository.environment.platformMirror}/agent-runtime-service@`;
  const service = images.filter(
    (image) =>
      image.includes("agent-runtime-service") ||
      image.includes("agent-runtime/service"),
  );
  assert.ok(service.length > 0, "the components name the service image");
  assert.ok(
    service.every((image) => image.startsWith(mirror)),
    `the service image must start with ${mirror}, got ${service.join(", ")}`,
  );
});
