import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { goldenPathArgs } from "./golden-path-args.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("../config/index.js", () => ({
  appDeliveryFlag: "app-delivery",
  autoscalingFlag: "autoscaling-defaults",
  goldenPathDatabasesFlag: "golden-path-databases",
  organizationServiceApisFlag: "platform-organization-service-apis",
  platformArgocdDeliveryFlag: "platform-argocd-delivery",
  platformPortalFlag: "platform-portal",
  committedEnvironment: vi.fn(),
  gatewayClassName: vi.fn(),
  helmInstalledComponents: vi.fn(),
  keycloakHostname: vi.fn(),
  platformPlan: vi.fn(),
}));

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const base = fakeRepository();
const repository = {
  ...base,
  environment: {
    ...base.environment,
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { namespace: "g", name: "g", port: 8443 },
  },
};
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function git() {
  return fakeRunner((_command, args) =>
    args.includes("rev-parse")
      ? `${sha}\n`
      : "https://github.com/corekraft/kore.git\n",
  );
}

function compose(on: boolean, runner = git().runner) {
  return composeGoldenPathDelivery(
    {
      ...repository,
      environment: {
        ...repository.environment,
        features: { "golden-path-databases": on },
      },
    },
    runner,
    "template.lock.json",
  );
}

beforeEach(() => {
  vi.mocked(refuseUnacceptedDatabases).mockReset();
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
  vi.mocked(keycloakHostname).mockReturnValue("keycloak.kore.internal");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
});

test("with golden-path-databases on the values carry serviceDatabases, so the sync passes each record's databases to its workload", async () => {
  const composed = await compose(true);
  expect(composed.goldenPathDelivery?.serviceDatabases).toBe(true);
});

test("with golden-path-databases off the values carry no serviceDatabases, so the flag-off Application is unchanged", async () => {
  const composed = await compose(false);
  expect(composed.goldenPathDelivery).not.toHaveProperty("serviceDatabases");
});

const delivery = fakeComponent({ name: "kore-golden-path-delivery" });

test("while the flag is on, the delivery chart gets serviceDatabases=true", async () => {
  const args = goldenPathArgs(await compose(true), delivery);
  expect(args.slice(-2)).toEqual(["--set", "serviceDatabases=true"]);
});

test("while the flag is off, the delivery chart gets no serviceDatabases argument, so the flag-off render is unchanged", async () => {
  const args = goldenPathArgs(await compose(false), delivery);
  expect(args.some((arg) => arg.includes("serviceDatabases"))).toBe(false);
});

test("with the flag on, the records at the delivered revision are checked against the workload chart with the lock's images", async () => {
  const { runner } = git();
  await compose(true, runner);
  expect(refuseUnacceptedDatabases).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ root: "/repo" }),
    runner,
    sha,
    lock.entries,
  );
});

test("with the flag on, a refused record stops composition, so nothing is applied", async () => {
  vi.mocked(refuseUnacceptedDatabases).mockRejectedValue(
    new Error("infra/services/auth.yaml: refused"),
  );
  await expect(compose(true)).rejects.toThrow("infra/services/auth.yaml");
});

test("with the flag off, no record's databases are checked, so the flag-off up is unchanged", async () => {
  await compose(false);
  expect(refuseUnacceptedDatabases).not.toHaveBeenCalled();
});
