import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { trustedSigners } from "./image-trust.js";
import { releaseVerifySubjects } from "./release-verify-subjects.js";

vi.mock("./image-trust.js", () => ({
  localSigner: "local-kore-key",
  trustedSigners: vi.fn(),
}));

const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";

beforeEach(() => {
  vi.clearAllMocks();
});

test("a keyless authority gives its release subjects", () => {
  vi.mocked(trustedSigners).mockReturnValue([release]);
  const repository = fakeRepository({
    environment: fakeEnvironment({ name: "kore-nonprod" }),
  });

  expect(releaseVerifySubjects(repository)).toEqual([release]);
  expect(trustedSigners).toHaveBeenCalledWith(repository);
});

test("a key authority is refused by name, with the environment and the fix, and gives no signer", () => {
  vi.mocked(trustedSigners).mockReturnValue(["local-kore-key"]);
  const repository = fakeRepository({
    environment: fakeEnvironment({ name: "local" }),
  });

  expect(() => releaseVerifySubjects(repository)).toThrow(
    "images verify-release needs keyless trust.subjects, and the environment local trusts a key (local-kore-key), which names no workflow subject. To fix: run it with --environment <name> for an environment whose kore-image-policy values set trust.type keyless with trust.subjects, such as kore-nonprod or kore-prod",
  );
});

test("an environment with no image trust gives no subject, so each component fails closed", () => {
  vi.mocked(trustedSigners).mockReturnValue([]);

  expect(releaseVerifySubjects(fakeRepository())).toEqual([]);
});
