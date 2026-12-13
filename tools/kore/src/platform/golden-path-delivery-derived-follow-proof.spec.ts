import { expect, test } from "vitest";
import { followRevisionValues } from "./golden-path-delivery-derived.js";
import { fakeRepository } from "./platform-support.js";

function nonprod(
  features: Record<string, boolean>,
  goldenPathProofFlag?: string,
) {
  return fakeRepository({
    name: "nonprod",
    features,
    ...(goldenPathProofFlag === undefined ? {} : { goldenPathProofFlag }),
  });
}

test("with golden-path-follow-proof on and a proof flag name set, the values carry that name as followProof", () => {
  expect(
    followRevisionValues(
      nonprod({ "golden-path-follow-proof": true }, "golden-path-databases"),
    ),
  ).toEqual({ followProof: "golden-path-databases" });
});

test("with golden-path-follow-proof off, the values carry no followProof, so the flag-off values are unchanged", () => {
  expect(
    followRevisionValues(
      nonprod({ "golden-path-follow-proof": false }, "golden-path-databases"),
    ),
  ).toEqual({});
});

test("with golden-path-follow-proof on and no goldenPathProofFlag in the overlay, refuses and names the overlay key to add", () => {
  expect(() =>
    followRevisionValues(nonprod({ "golden-path-follow-proof": true })),
  ).toThrow(
    'golden-path-follow-proof is on in nonprod but goldenPathProofFlag is not set; add "goldenPathProofFlag": "<flag name>" to the nonprod overlay, or turn golden-path-follow-proof off',
  );
});

test("with golden-path-follow-proof on and a goldenPathProofFlag that is not a flag name, refuses and names the pattern", () => {
  expect(() =>
    followRevisionValues(
      nonprod({ "golden-path-follow-proof": true }, "Golden_Path"),
    ),
  ).toThrow(
    "goldenPathProofFlag Golden_Path must be lowercase letters, digits and hyphens, starting with a letter",
  );
});

test("with golden-path-follow-main and golden-path-follow-proof both on, refuses, since the revision can follow one branch", () => {
  expect(() =>
    followRevisionValues(
      nonprod(
        { "golden-path-follow-proof": true, "golden-path-follow-main": true },
        "golden-path-databases",
      ),
    ),
  ).toThrow(
    "golden-path-follow-main and golden-path-follow-proof are both on; the revision can follow one branch, so turn one of them off",
  );
});
