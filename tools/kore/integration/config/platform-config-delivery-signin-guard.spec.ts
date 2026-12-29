import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  admitted,
  appProject,
  composed,
  renderDelivery,
  withFlags,
} from "../platform-config-delivery-project-support.js";

const guardKind = "constraints.gatekeeper.sh/KoreSigninUserGuard";
const guardName = "KoreSigninUserGuard";
const flag = "signin-test-user-proof";
const environments = [
  "local",
  "nonprod",
  "prod",
  "vps",
  "managed-example",
] as const;

function withSigninFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: on },
    },
  };
}

test("the AppProject admits the sign-in test user's guard kind while signin-test-user-proof is on", async () => {
  const repository = withSigninFlag(await withFlags(true), true);
  const { docs } = await renderDelivery(repository);
  assert.ok(admitted(appProject(docs)).clusterKinds.includes(guardKind));
}, 120_000);

test("the AppProject does not admit the sign-in test user's guard kind once signin-test-user-proof is off, with every other flag on", async () => {
  const repository = withSigninFlag(await withFlags(true), false);
  const { docs } = await renderDelivery(repository);
  assert.equal(
    admitted(appProject(docs)).clusterKinds.includes(guardKind),
    false,
  );
}, 120_000);

test("with signin-test-user-proof off, managed-example composes no delivery, so no AppProject holds the sign-in test user guard", async () => {
  const repository = withSigninFlag(
    await loadRepository("managed-example"),
    false,
  );
  const { chartDelivery } = await composed(repository);
  assert.equal(chartDelivery, undefined);
}, 120_000);

for (const environment of environments.filter(
  (name) => name !== "managed-example",
)) {
  test(`with signin-test-user-proof off, the ${environment} delivery render holds no sign-in test user guard, so it renders as before`, async () => {
    const repository = withSigninFlag(await loadRepository(environment), false);
    const { docs } = await renderDelivery(repository);
    assert.equal(
      docs.some((doc) => doc.includes(guardName)),
      false,
    );
  }, 120_000);
}
