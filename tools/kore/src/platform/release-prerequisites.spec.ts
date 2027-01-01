import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, platformDnsOn } from "../config/index.js";
import { ensureLocalCaTrust } from "../security/index.js";
import { enrollSharedGatewayRoute } from "./enrollment.js";
import { waitForKeycloakRealm } from "./keycloak-realm-wait.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";
import { prepareConfigurationRelease } from "./release-prerequisites.js";

vi.mock("../config/index.js");
vi.mock("../security/index.js");
vi.mock("./enrollment.js");
vi.mock("./keycloak-realm-wait.js");

const repository = fakeRepository();
const portal = fakeComponent({
  name: "kore-platform-backstage",
  namespace: "backstage",
});
const prober = fakeComponent({
  name: "kore-canary-prober",
  namespace: "canary-prober",
});
const signInTestUser = fakeComponent({
  name: "kore-signin-test-user",
  namespace: "kore-signin-test",
});
const agentRuntime = fakeComponent({
  name: "kore-agent-runtime",
  namespace: "agent-runtime--nonprod",
});
const other = fakeComponent({ name: "policy", namespace: "kore-system" });

let order: string[];

beforeEach(() => {
  vi.resetAllMocks();
  order = [];
  vi.mocked(platformDnsOn).mockReturnValue(true);
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(ensureLocalCaTrust).mockImplementation(async (_r, _n, ns) => {
    order.push(`ca:${ns}`);
  });
  vi.mocked(enrollSharedGatewayRoute).mockImplementation(async (_r, _n, c) => {
    order.push(`shared-gateway:${c.name}`);
  });
  vi.mocked(waitForKeycloakRealm).mockImplementation(async () => {
    order.push("keycloak-realm");
  });
});

test("with the platform DNS on the portal's pods get the local CA, in the portal's namespace, before its route is enrolled", async () => {
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, portal);
  expect(order).toEqual([
    "ca:backstage",
    "shared-gateway:kore-platform-backstage",
    "keycloak-realm",
  ]);
  expect(ensureLocalCaTrust).toHaveBeenCalledWith(
    repository,
    runner,
    "backstage",
  );
});

test("with the platform DNS on the canary prober's pods get the local CA, in the prober's namespace", async () => {
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, prober);
  expect(order).toEqual([
    "ca:canary-prober",
    "shared-gateway:kore-canary-prober",
  ]);
  expect(ensureLocalCaTrust).toHaveBeenCalledWith(
    repository,
    runner,
    "canary-prober",
  );
});

test("with the platform DNS on, the sign-in test user's pods get the local CA, in its namespace, before its route is enrolled", async () => {
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, signInTestUser);
  expect(order).toEqual([
    "ca:kore-signin-test",
    "shared-gateway:kore-signin-test-user",
  ]);
  expect(ensureLocalCaTrust).toHaveBeenCalledWith(
    repository,
    runner,
    "kore-signin-test",
  );
});

test("with the platform DNS left out, the sign-in test user writes no local CA", async () => {
  vi.mocked(platformDnsOn).mockReturnValue(false);
  await prepareConfigurationRelease(
    repository,
    fakeRunner().runner,
    signInTestUser,
  );
  expect(ensureLocalCaTrust).not.toHaveBeenCalled();
});

test("with the agent-runtime service client flag on and the platform DNS on, the agent runtime's pods get the local CA in its namespace before the namespace is enrolled", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "agent-runtime-service-client",
  );
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, agentRuntime);
  expect(order).toEqual([
    "ca:agent-runtime--nonprod",
    "shared-gateway:kore-agent-runtime",
  ]);
  expect(ensureLocalCaTrust).toHaveBeenCalledWith(
    repository,
    runner,
    "agent-runtime--nonprod",
  );
});

test("with the agent-runtime service client flag off the agent runtime writes no local CA, as kore-nonprod does today", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await prepareConfigurationRelease(
    repository,
    fakeRunner().runner,
    agentRuntime,
  );
  expect(ensureLocalCaTrust).not.toHaveBeenCalled();
});

test("with the agent-runtime service client flag on and the platform DNS left out, the agent runtime writes no local CA", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(platformDnsOn).mockReturnValue(false);
  await prepareConfigurationRelease(
    repository,
    fakeRunner().runner,
    agentRuntime,
  );
  expect(ensureLocalCaTrust).not.toHaveBeenCalled();
});

test("the local CA is applied for no component but the portal, the canary prober, the sign-in test user and the agent runtime with its flag on, nor for any of them with the platform DNS left out or the agent runtime flag off", async () => {
  await prepareConfigurationRelease(repository, fakeRunner().runner, other);
  await prepareConfigurationRelease(
    repository,
    fakeRunner().runner,
    agentRuntime,
  );
  vi.mocked(platformDnsOn).mockReturnValue(false);
  await prepareConfigurationRelease(repository, fakeRunner().runner, portal);
  await prepareConfigurationRelease(repository, fakeRunner().runner, prober);
  expect(ensureLocalCaTrust).not.toHaveBeenCalled();
});

test("every component is offered to the shared Gateway enrollment, which decides on its own flags", async () => {
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, other);
  expect(enrollSharedGatewayRoute).toHaveBeenCalledWith(
    repository,
    runner,
    other,
  );
});

test("a missing local CA stops the portal's preparation before its namespace is enrolled", async () => {
  vi.mocked(ensureLocalCaTrust).mockRejectedValue(
    new Error("the local CA is missing"),
  );
  await expect(
    prepareConfigurationRelease(repository, fakeRunner().runner, portal),
  ).rejects.toThrow("the local CA is missing");
  expect(enrollSharedGatewayRoute).not.toHaveBeenCalled();
});

test("the portal waits for the Keycloak realm after its other prerequisites, so the proxy never starts against a Keycloak with no endpoint", async () => {
  const { runner } = fakeRunner();
  await prepareConfigurationRelease(repository, runner, portal);
  expect(waitForKeycloakRealm).toHaveBeenCalledWith(repository, runner);
  expect(order.at(-1)).toBe("keycloak-realm");
});

test("no other component waits for the Keycloak realm", async () => {
  await prepareConfigurationRelease(repository, fakeRunner().runner, other);
  expect(waitForKeycloakRealm).not.toHaveBeenCalled();
});

test("a realm that never answers stops the portal's release before it is applied", async () => {
  vi.mocked(waitForKeycloakRealm).mockRejectedValue(
    new Error("the Keycloak realm platform did not answer"),
  );
  await expect(
    prepareConfigurationRelease(repository, fakeRunner().runner, portal),
  ).rejects.toThrow("the Keycloak realm platform did not answer");
});
