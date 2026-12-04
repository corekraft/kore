import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { flagManifestErrors } from "./flag-manifest.js";
import { committedEnvironment } from "./provider.js";
import type { FlagManifest, Repository } from "./types.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("local");
});

const manifest: FlagManifest = {
  flags: [
    {
      name: "ingress-agentgateway",
      kind: "feature",
      applies: ["local", "vps"],
    },
    {
      name: "in-cluster-ca",
      kind: "environment",
      applies: ["vps"],
      neverRetire: true,
    },
    {
      name: "local-image-reuse",
      kind: "environment",
      applies: ["local"],
      neverRetire: true,
    },
    { name: "tick-self-update", kind: "harness", applies: ["local"] },
  ],
};

function repositoryOf(
  environment: Parameters<typeof fakeEnvironment>[0],
): Repository {
  return fakeRepository({
    environment: fakeEnvironment(environment),
    flags: manifest,
  });
}

test("the nightly scratch copy of the local overlay validates against the local entries, harness flags included", () => {
  const repository = repositoryOf({
    name: "nightly",
    features: {
      "ingress-agentgateway": true,
      "local-image-reuse": true,
      "tick-self-update": false,
    },
  });
  expect(flagManifestErrors(repository)).toEqual([]);
  expect(vi.mocked(committedEnvironment)).toHaveBeenCalledWith(
    repository.environment,
  );
});

test("a k3d overlay under another name is refused a flag local does not apply, naming the overlay and local", () => {
  const repository = repositoryOf({
    name: "nightly",
    features: { "in-cluster-ca": false },
  });
  expect(flagManifestErrors(repository)).toEqual([
    "flag in-cluster-ca is in the nightly overlay but its entry applies to vps only; add local to its applies or remove it from the nightly overlay (ADR 0148)",
  ]);
});
