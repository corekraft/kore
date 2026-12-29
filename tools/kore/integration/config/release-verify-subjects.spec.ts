import { expect, test } from "vitest";
import {
  loadRepository,
  releaseVerifySubjects,
  trustedAppSubjects,
} from "../../src/config/index.js";

const previousAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@5bc4b7124cb2be0ab3e4c500dca089fe8756cd51";
const middleAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@dd2330f6291334ae196c47bc44d06eaca5ce8bb8";
const currentAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@230ed42ce8b417f70d8d05d2c4c294bf8e070ffd";
const nextAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@72647a9e49adff742e94cb42217c07dc15ec9cf8";
const antepenultimateAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@35f131b583f2e56a8e4cadf513b914981a5ff696";
const penultimateAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@17c325a7249ac73e60e6964dd2a2e4fd2eef0147";
const newestAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@b0cf702dce033b19dff40c4dfa73359fc1606c2c";
const scanningAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@7004ac19c1838f2f3d9bdfc85202f900b8a6c9c5";
const legacyFormAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@f74adba696a53b244ebcb99276517051710a8299";
const formerPinAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@47edb19a16c1ffd4be0596585c826df5bdc8f787";
const correctedPinAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@94f8283ddb8769ee027a1c56ae20532fae62dd07";
const turnOnPinAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const identityTestCorrectionAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@6a6a00927b50ee43ad8fada78c1b1a8c9ded258c";
const releaseSubjects = [
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.1.1",
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.2.0",
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.3.1",
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.3.2",
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0",
];

test("the real local overlay trusts a key, so verify-release refuses it by name and gives no subject to verify against", async () => {
  const repository = await loadRepository("local");

  expect(() => releaseVerifySubjects(repository)).toThrow(
    "images verify-release needs keyless trust.subjects, and the environment local trusts a key (local-kore-key)",
  );
});

for (const environment of ["nonprod", "prod"]) {
  test(`verify-release of ${environment} checks the five release subjects and the app subjects of its own overlay, once, while app-image-trust is off`, async () => {
    const repository = await loadRepository(environment);

    expect(trustedAppSubjects(repository)).toEqual([]);
    expect(releaseVerifySubjects(repository)).toEqual([
      ...releaseSubjects,
      previousAppSubject,
      middleAppSubject,
      currentAppSubject,
      ...(environment === "nonprod" ? [nextAppSubject] : []),
      antepenultimateAppSubject,
      penultimateAppSubject,
      newestAppSubject,
      scanningAppSubject,
      ...(environment === "nonprod"
        ? [
            legacyFormAppSubject,
            formerPinAppSubject,
            correctedPinAppSubject,
            turnOnPinAppSubject,
            identityTestCorrectionAppSubject,
          ]
        : []),
    ]);
  });
}
