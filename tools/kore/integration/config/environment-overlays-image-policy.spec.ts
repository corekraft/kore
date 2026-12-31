import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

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

const appSubjectsByEnvironment = {
  nonprod: [
    previousAppSubject,
    middleAppSubject,
    currentAppSubject,
    nextAppSubject,
    antepenultimateAppSubject,
    penultimateAppSubject,
    newestAppSubject,
    scanningAppSubject,
    legacyFormAppSubject,
    formerPinAppSubject,
    correctedPinAppSubject,
    turnOnPinAppSubject,
    identityTestCorrectionAppSubject,
  ],
  prod: [
    previousAppSubject,
    middleAppSubject,
    currentAppSubject,
    antepenultimateAppSubject,
    penultimateAppSubject,
    newestAppSubject,
    scanningAppSubject,
  ],
};

function withoutTrustKeys(
  values: Record<string, unknown> | undefined,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  const trust = values?.["trust"];
  if (values === undefined || typeof trust !== "object" || trust === null) {
    return values;
  }
  return {
    ...values,
    trust: Object.fromEntries(
      Object.entries(trust).filter(([key]) => !keys.includes(key)),
    ),
  };
}

function mirrorSubjectsOf(
  values: Record<string, unknown> | undefined,
): unknown {
  const trust = values?.["trust"];
  return typeof trust === "object" &&
    trust !== null &&
    "agentRuntimeMirrorSubjects" in trust
    ? trust.agentRuntimeMirrorSubjects
    : undefined;
}

function appSubjectsOf(values: Record<string, unknown> | undefined): unknown {
  const trust = values?.["trust"];
  return typeof trust === "object" && trust !== null && "appSubjects" in trust
    ? trust.appSubjects
    : undefined;
}

test("the nonprod and prod overlays read their own image-policy values, a copy of the vps trust plus their own app subjects", async () => {
  const vps = await loadRepository("vps");
  for (const name of ["nonprod", "prod"] as const) {
    const repository = await loadRepository(name);
    const paths =
      repository.environment.componentValues?.["kore-image-policy"] ?? [];
    assert.deepEqual(paths, [
      `infra/environments/${name}/values/image-policy.yaml`,
    ]);
    if (name === "nonprod") {
      assert.deepEqual(
        mirrorSubjectsOf(repository.imageTrustValues),
        [
          formerPinAppSubject,
          correctedPinAppSubject,
          turnOnPinAppSubject,
          identityTestCorrectionAppSubject,
        ],
        name,
      );
    }
    const mirrorKeys = name === "nonprod" ? ["agentRuntimeMirrorSubjects"] : [];
    assert.deepEqual(
      withoutTrustKeys(repository.imageTrustValues, [
        "appSubjects",
        ...mirrorKeys,
      ]),
      withoutTrustKeys(vps.imageTrustValues, ["appSubjects"]),
      name,
    );
    assert.deepEqual(
      appSubjectsOf(repository.imageTrustValues),
      appSubjectsByEnvironment[name],
      name,
    );
  }
});
