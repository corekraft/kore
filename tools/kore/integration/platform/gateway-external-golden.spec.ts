import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

function withFeatures(
  repository: Repository,
  features: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
    },
  };
}

async function golden(name: string): Promise<string> {
  const repository = await loadRepository("vps");
  return readFile(
    `${repository.root}/tools/kore/src/platform/fixtures/${name}`,
    "utf8",
  );
}

test.each([
  ["local", "platform-config-overlay-local.yaml", {}],
  ["managed-example", "platform-config-overlay-managed-example.yaml", {}],
  [
    "vps",
    "platform-config-overlay-vps.yaml",
    { "platform-shared-gateway": false },
  ],
])(
  "with both new flags off the %s platform-config render is byte-identical to its golden fixture",
  async (name, file, overrides) => {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.["external-gateway"], false);
    assert.equal(
      repository.environment.features?.["service-listener-sets"],
      false,
    );
    assert.equal(
      render(
        withFeatures(repository, {
          "suborg-gateway-listeners": false,
          "host-published-ports": false,
          ...overrides,
        }),
      ),
      await golden(file),
    );
  },
);
