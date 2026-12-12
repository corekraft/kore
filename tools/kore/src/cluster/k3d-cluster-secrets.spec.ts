import { beforeEach, expect, test, vi } from "vitest";
import {
  k3dTrustDirectory,
  k3dTrustVolumeArgs,
  koreManagesRegistryAuth,
  registryAddress,
  writeK3dRegistriesConfig,
} from "../images/index.js";
import { k3dCreateArgs } from "./k3d-cluster.js";
import { commandLines, fakeK3d, fakeRepository } from "./cluster-support.js";
import { waitForClusterReady } from "./readiness.js";
import { refuseDrift } from "./k3d-listing.js";
import {
  createArgs,
  LIST,
  NAMESPACE_CHECK,
  TRUST,
  TRUST_VOLUMES,
  up,
} from "./k3d-cluster-support.js";

vi.mock("../images/index.js");
vi.mock("../config/index.js", () => ({
  driftListingMappingsFlag: "drift-listing-mappings",
  k3dSecretsEncryptionFlag: "k3d-secrets-encryption",
  featureEnabled: (
    environment: { features?: Record<string, boolean> },
    flag: string,
  ): boolean => environment.features?.[flag] === true,
}));
vi.mock("./k3d-drift.js", () => ({ apiHostAddress: () => "127.0.0.1" }));
vi.mock("./k3d-ports.js", () => ({
  activePorts: (environment: { k3d: { ports: unknown } }) =>
    environment.k3d.ports,
  checkHostPorts: vi.fn(),
}));
vi.mock("./readiness.js");
vi.mock("./k3d-listing.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./k3d-listing.js")>()),
  refuseDrift: vi.fn(),
}));

const SECRETS_ENCRYPTION = "--secrets-encryption@server:*";

beforeEach(() => {
  vi.mocked(refuseDrift).mockResolvedValue(undefined);
  vi.mocked(k3dTrustDirectory).mockReturnValue(TRUST);
  vi.mocked(k3dTrustVolumeArgs).mockReturnValue(TRUST_VOLUMES);
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(true);
  vi.mocked(registryAddress).mockReturnValue("10.96.0.50:5000");
  vi.mocked(writeK3dRegistriesConfig).mockResolvedValue(undefined);
  vi.mocked(waitForClusterReady).mockResolvedValue(undefined);
});

test("a k3d create with the secrets-encryption flag on passes the k3s argument that encrypts Secrets at rest", () => {
  const encrypted = fakeRepository({
    features: { "k3d-secrets-encryption": true },
  });
  expect(k3dCreateArgs(encrypted, TRUST)).toEqual(
    createArgs(TRUST_VOLUMES, ["--k3s-arg", SECRETS_ENCRYPTION]),
  );
});

test("a k3d create with the secrets-encryption flag off passes no secrets-encryption argument", () => {
  const plain = fakeRepository({
    features: { "k3d-secrets-encryption": false },
  });
  expect(k3dCreateArgs(plain, TRUST)).toEqual(createArgs());
  expect(k3dCreateArgs(plain, TRUST)).not.toContain(SECRETS_ENCRYPTION);
});

test("a stopped cluster created before the flag was on is started, not recreated, and gains no secrets-encryption argument", async () => {
  const encrypted = fakeRepository({
    features: { "k3d-secrets-encryption": true },
  });
  const stopped = fakeK3d(0);
  await up(stopped.runner, encrypted);
  expect(commandLines(stopped.run)).toEqual([
    LIST,
    "k3d cluster start kore-local --wait --timeout 300s",
    LIST,
    NAMESPACE_CHECK,
  ]);
  expect(commandLines(stopped.run).join("\n")).not.toContain(
    "secrets-encryption",
  );
});
