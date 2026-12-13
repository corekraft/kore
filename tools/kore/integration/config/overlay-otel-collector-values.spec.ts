import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const mirrorValuesOn = { features: { "overlay-mirror-values": true } };

async function overlayValues(
  name: string,
  component: string,
): Promise<Record<string, unknown>> {
  const repository = await loadRepository(name, undefined, mirrorValuesOn);
  const merged: Record<string, unknown> = {};
  for (const path of repository.environment.componentValues?.[component] ??
    []) {
    Object.assign(
      merged,
      JSON.parse(await readFile(join(repository.root, path), "utf8")),
    );
  }
  return merged;
}

const clusters: Record<string, string> = {
  nonprod: "kore-nonprod",
  prod: "kore-prod",
};

for (const [name, cluster] of Object.entries(clusters)) {
  test(`the ${name} overlay tags telemetry with the ${cluster} cluster and the ${name} environment`, async () => {
    const values = (await overlayValues(name, "otel-collector")) as {
      config?: {
        processors?: {
          "resource/environment"?: { attributes?: unknown };
        };
      };
    };
    assert.deepEqual(
      values.config?.processors?.["resource/environment"]?.attributes,
      [
        { key: "k8s.cluster.name", value: cluster, action: "upsert" },
        { key: "deployment.environment.name", value: name, action: "upsert" },
      ],
    );
  });
}
