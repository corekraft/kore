import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { flagManifestErrors } from "./flag-manifest.js";
import type { FlagManifest, Repository } from "./types.js";
import { committedEnvironment } from "./provider.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("nonprod");
});

function repositoryOf(
  features: Record<string, boolean>,
  flags: FlagManifest,
): Repository {
  return fakeRepository({
    environment: fakeEnvironment({ name: "nonprod", features }),
    flags,
  });
}

const loginPair: FlagManifest = {
  flags: [
    {
      name: "openbao-restore-login",
      kind: "environment",
      applies: ["nonprod"],
    },
    {
      name: "openbao-operator-login",
      kind: "environment",
      applies: ["nonprod"],
    },
  ],
};

test("an overlay that turns both login flags on is refused, naming both flags and the fix", () => {
  const repository = repositoryOf(
    {
      "openbao-restore-login": true,
      "openbao-operator-login": true,
    },
    loginPair,
  );
  expect(flagManifestErrors(repository)).toEqual([
    "flags openbao-restore-login and openbao-operator-login are both on in the nonprod overlay; the login pair allows one login at a time. To fix: turn one of them off in the nonprod overlay, then rerun",
  ]);
});

test("an overlay that turns only one login flag on has no login pair error", () => {
  const repository = repositoryOf(
    {
      "openbao-restore-login": true,
      "openbao-operator-login": false,
    },
    loginPair,
  );
  expect(flagManifestErrors(repository)).toEqual([]);
});

test("an overlay that leaves both login flags out has no login pair error", () => {
  const repository = repositoryOf({}, loginPair);
  expect(flagManifestErrors(repository)).toEqual([]);
});
