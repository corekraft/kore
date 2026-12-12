import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { flagManifestErrors } from "./flag-manifest.js";
import type { FlagManifest, Repository } from "./types.js";
import { committedEnvironment } from "./provider.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("local");
});

function repositoryOf(
  environment: Parameters<typeof fakeEnvironment>[0],
  flags: FlagManifest,
): Repository {
  return fakeRepository({
    environment: fakeEnvironment(environment),
    flags,
  });
}

const manifest: FlagManifest = {
  flags: [
    { name: "platform-shared-gateway", kind: "feature", applies: ["local"] },
    {
      name: "service-listener-sets",
      kind: "feature",
      applies: ["local"],
      requires: ["platform-shared-gateway"],
    },
    {
      name: "external-gateway-static-listener",
      kind: "feature",
      applies: ["local"],
      requires: ["platform-shared-gateway"],
    },
    {
      name: "external-gateway",
      kind: "feature",
      applies: ["local"],
      requiresAny: [
        "service-listener-sets",
        "external-gateway-static-listener",
      ],
    },
  ],
};

test("external-gateway on with neither service-listener-sets nor external-gateway-static-listener on is refused, naming both ways to meet it", () => {
  const repository = repositoryOf(
    {
      name: "local",
      features: {
        "platform-shared-gateway": true,
        "service-listener-sets": false,
        "external-gateway-static-listener": false,
        "external-gateway": true,
      },
    },
    manifest,
  );
  expect(flagManifestErrors(repository)).toEqual([
    'flag external-gateway is on in the local overlay but requires one of service-listener-sets or external-gateway-static-listener, and none is on there; set "service-listener-sets": true or "external-gateway-static-listener": true in the local overlay, or turn external-gateway off',
  ]);
});

test("external-gateway on with only external-gateway-static-listener on is accepted, with service-listener-sets off", () => {
  const repository = repositoryOf(
    {
      name: "local",
      features: {
        "platform-shared-gateway": true,
        "service-listener-sets": false,
        "external-gateway-static-listener": true,
        "external-gateway": true,
      },
    },
    manifest,
  );
  expect(flagManifestErrors(repository)).toEqual([]);
});

test("external-gateway on with only service-listener-sets on is still accepted, with the static listener off", () => {
  const repository = repositoryOf(
    {
      name: "local",
      features: {
        "platform-shared-gateway": true,
        "service-listener-sets": true,
        "external-gateway-static-listener": false,
        "external-gateway": true,
      },
    },
    manifest,
  );
  expect(flagManifestErrors(repository)).toEqual([]);
});

test("a requiresAny that names an undeclared flag is refused, naming the flag and the manifest", () => {
  const repository = repositoryOf(
    { name: "local", features: { "external-gateway": false } },
    {
      flags: [
        {
          name: "external-gateway",
          kind: "feature",
          applies: ["local"],
          requiresAny: ["service-listener-sets"],
        },
      ],
    },
  );
  expect(flagManifestErrors(repository)).toEqual([
    "flag external-gateway lists service-listener-sets in requiresAny, which has no entry in infra/catalog/flags.yaml; declare service-listener-sets in the manifest or drop it from the requiresAny of external-gateway",
  ]);
});
