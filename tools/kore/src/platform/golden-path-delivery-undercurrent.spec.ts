import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git, koreRepositoryURL } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-app-references.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./kore-repository.js");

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

function withFlag(on: boolean) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { "undercurrent-delivery": on },
    },
  };
}

function withEnvironment(name: string, features: Record<string, boolean>) {
  return {
    ...repository,
    environment: { ...repository.environment, name, features },
  };
}

function readUndercurrentRecord(read: () => Promise<string>) {
  const readByPath = async (path: string) =>
    path.endsWith("undercurrent.yaml") ? read() : JSON.stringify(lock);
  vi.mocked(readFile).mockImplementation(
    readByPath as unknown as typeof readFile,
  );
}

function recordNaming(environments: string[]) {
  return JSON.stringify({ spec: { environments } });
}

beforeEach(() => {
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
  vi.mocked(keycloakHostname).mockReturnValue("keycloak.kore.internal");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  readUndercurrentRecord(async () => recordNaming(["local"]));
});

test("with undercurrent-delivery on the values carry undercurrentDelivery, so the sync delivers the Undercurrent record", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.undercurrentDelivery).toBe(true);
});

test("refuses undercurrent-delivery on vps while suborg-tenancy is off and the Undercurrent record does not name vps, saying how to fix it", async () => {
  await expect(
    composeGoldenPathDelivery(
      withEnvironment("vps", { "undercurrent-delivery": true }),
      fakeRunner().runner,
      "template.lock.json",
    ),
  ).rejects.toThrow(
    "undercurrent-delivery is on in vps but suborg-tenancy is off, so the sync delivers infra/services/undercurrent.yaml, which does not name vps in spec.environments; name vps in that record, turn suborg-tenancy on, or turn undercurrent-delivery off",
  );
});

test("lets undercurrent-delivery on vps once the Undercurrent record names vps", async () => {
  readUndercurrentRecord(async () => recordNaming(["local", "vps"]));
  const composed = await composeGoldenPathDelivery(
    withEnvironment("vps", { "undercurrent-delivery": true }),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.undercurrentDelivery).toBe(true);
});

test("refuses undercurrent-delivery while suborg-tenancy is off and the Undercurrent record file is missing", async () => {
  readUndercurrentRecord(() =>
    Promise.reject(Object.assign(new Error("missing"), { code: "ENOENT" })),
  );
  await expect(
    composeGoldenPathDelivery(
      withFlag(true),
      fakeRunner().runner,
      "template.lock.json",
    ),
  ).rejects.toThrow("does not name local in spec.environments");
});

test("with suborg-tenancy on the Undercurrent record's environments are not checked, since the suborg records carry the vps record", async () => {
  readUndercurrentRecord(async () => recordNaming(["local"]));
  const composed = await composeGoldenPathDelivery(
    withEnvironment("vps", {
      "undercurrent-delivery": true,
      "suborg-tenancy": true,
      "suborg-delivery-project": true,
    }),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.undercurrentDelivery).toBe(true);
});

test("with undercurrent-delivery off the values carry no undercurrentDelivery key, so the sync holds the Undercurrent record", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty(
    "undercurrentDelivery",
  );
});
