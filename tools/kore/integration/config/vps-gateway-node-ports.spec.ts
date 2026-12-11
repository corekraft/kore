import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";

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

const beyondAlertContact = (warnings: readonly string[]) =>
  warnings.filter((w) => !w.startsWith("alerts have no contact point"));

const portTableErrors = (errors: readonly string[]) =>
  errors.filter((error) => /is not published|port-table/.test(error));

test("the real vps overlay, with host-published-ports on, passes validation with no port-table refusal", async () => {
  const repository = await loadRepository("vps");
  assert.equal(repository.environment.features?.["host-published-ports"], true);
  assert.deepEqual(
    beyondAlertContact(await validateRepository(repository)),
    [],
  );
});

test("with host-published-ports on, every Gateway node port the real vps overlay names is one the port table lists", async () => {
  const repository = withFeatures(await loadRepository("vps"), {
    "host-published-ports": true,
  });
  assert.deepEqual(portTableErrors(await validateRepository(repository)), []);
});
