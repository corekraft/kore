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
const appSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@5bc4b7124cb2be0ab3e4c500dca089fe8756cd51";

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

test("a keyless authority also gives the app subjects listed in its overlay, though the app-image-trust flag is off", () => {
  vi.mocked(trustedSigners).mockReturnValue([release]);
  const repository = fakeRepository({
    environment: fakeEnvironment({ name: "kore-nonprod" }),
    imageTrustValues: {
      trust: { type: "keyless", appSubjects: [appSubject] },
    },
  });

  expect(releaseVerifySubjects(repository)).toEqual([release, appSubject]);
});

test("a keyless authority with no appSubjects gives its release subjects alone", () => {
  vi.mocked(trustedSigners).mockReturnValue([release]);
  const repository = fakeRepository({
    environment: fakeEnvironment({ name: "kore-nonprod" }),
    imageTrustValues: { trust: { type: "keyless", subjects: [release] } },
  });

  expect(releaseVerifySubjects(repository)).toEqual([release]);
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
