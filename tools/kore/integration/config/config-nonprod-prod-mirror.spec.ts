import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  approvedImageList,
  findRoot,
  imageListErrors,
  loadRepository,
} from "../../src/config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "../../src/platform/index.js";

const run = promisify(execFile);
const mirror = "ghcr.io/corekraft/kore/mirror";
const mirrorValuesOn = { features: { "overlay-mirror-values": true } };

test("nonprod and prod declare the platform mirror that vps declares", async () => {
  const vps = await loadRepository("vps");
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    assert.equal(repository.environment.platformMirror, mirror, name);
    assert.equal(
      repository.environment.platformMirror,
      vps.environment.platformMirror,
      name,
    );
  }
});

test("nonprod and prod exempt the same namespaces from enrollment as vps, so the verifier's own namespaces stay out of enrollment", async () => {
  const vps = await loadRepository("vps");
  const vpsNamespaces = Object.keys(
    vps.environment.enrollmentExemptions ?? {},
  ).sort();
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    assert.deepEqual(
      Object.keys(repository.environment.enrollmentExemptions ?? {}).sort(),
      vpsNamespaces,
      name,
    );
  }
});

test("nonprod and prod pass the image list check against the platform mirror they declare", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    assert.deepEqual(await imageListErrors(repository), [], name);
  }
});

test("nonprod and prod approve the agent-runtime service and sandbox images, and the image list check passes with them", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    const names = approvedImageList(repository).map((entry) => entry.name);
    for (const image of [
      "agent-runtime-service",
      "agent-runtime-agent-sandbox",
    ]) {
      assert.ok(
        names.includes(image),
        `${name}: ${image} is approved for the release mirror`,
      );
    }
    assert.deepEqual(await imageListErrors(repository), [], name);
  }
});

test("nonprod and prod copy no vps host address, so the platform DNS host address stays a vps value", async () => {
  const root = await findRoot();
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    const layers =
      repository.environment.componentValues?.["kore-platform-dns"] ?? [];
    for (const layer of layers) {
      const text = await readFile(join(root, layer), "utf8");
      assert.doesNotMatch(text, /hostAddress/, `${name}: ${layer}`);
    }
  }
});

test("nonprod and prod render prometheus with no tag-only container, so the image inventory gate reads only digests", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name, undefined, mirrorValuesOn);
    const component = repository.catalog.components.find(
      (c) => c.name === "prometheus",
    );
    assert.ok(component, "the catalog names the prometheus component");
    const { stdout } = await run(
      "helm",
      withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      {
        maxBuffer: 64 * 1024 * 1024,
        ...envOption(helmEnv(repository, component)),
      },
    );
    const tagOnly = [
      ...stdout.matchAll(/^\s*-?\s*image:\s*"?([^"\s]+)"?\s*$/gm),
    ]
      .map((match) => match[1])
      .filter((image) => !/@sha256:[0-9a-f]{64}$/.test(image ?? ""));
    assert.deepEqual(tagOnly, [], name);
  }
});
