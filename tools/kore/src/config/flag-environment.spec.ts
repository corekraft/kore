import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { flagEnvironment, flagManifestErrors } from "./flag-manifest.js";
import { isLocalProvider } from "./provider.js";
import type { FlagManifest, Repository } from "./types.js";

vi.mock("./provider.js", () => ({ isLocalProvider: vi.fn() }));

beforeEach(() => {
  vi.mocked(isLocalProvider).mockReset().mockReturnValue(true);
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

test("a k3d overlay reads the flag entries of local whatever its name, asking the provider check of that overlay", () => {
  const nightly = fakeEnvironment({ name: "nightly" });
  expect(flagEnvironment(nightly)).toBe("local");
  expect(vi.mocked(isLocalProvider)).toHaveBeenCalledWith(nightly);
});

test("an overlay that is not on k3d reads the flag entries of its own name", () => {
  vi.mocked(isLocalProvider).mockReturnValue(false);
  expect(
    flagEnvironment(fakeEnvironment({ name: "vps", provider: "managed" })),
  ).toBe("vps");
});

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
