import { expect, test } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { releaseVerifySubjects } from "./release-verify-subjects.js";
import type { Repository } from "./types.js";

const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";

function repositoryWith(
  environment: string,
  trust: Record<string, unknown> | undefined,
): Repository {
  return fakeRepository({
    environment: fakeEnvironment({ name: environment }),
    ...(trust === undefined ? {} : { imageTrustValues: { trust } }),
  });
}

test("a keyless authority gives its release subjects", () => {
  const repository = repositoryWith("kore-nonprod", {
    type: "keyless",
    subjects: [release],
  });

  expect(releaseVerifySubjects(repository)).toEqual([release]);
});

test("a key authority is refused by name, with the environment and the fix, and gives no signer", () => {
  const repository = repositoryWith("local", {
    type: "key",
    keyRef: { name: "local-kore-key", namespace: "cosign-system" },
  });

  expect(() => releaseVerifySubjects(repository)).toThrow(
    "images verify-release needs keyless trust.subjects, and the environment local trusts a key (local-kore-key), which names no workflow subject. To fix: run it with --environment <name> for an environment whose kore-image-policy values set trust.type keyless with trust.subjects, such as kore-nonprod or kore-prod",
  );
});

test("an environment with no image trust gives no subject, so each component fails closed", () => {
  expect(releaseVerifySubjects(repositoryWith("local", undefined))).toEqual([]);
});
