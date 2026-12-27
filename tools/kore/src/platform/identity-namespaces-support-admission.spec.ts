import { expect, test } from "vitest";
import { fakeRepository } from "./platform-support.js";
import {
  admissionCheckOf,
  imageInventoryReading,
  type DeclaredNamespace,
} from "./identity-namespaces-support.js";

function environmentOf(environment: Record<string, unknown>) {
  return fakeRepository({ name: "fixture", ...environment }).environment;
}

const catalogNamespace: DeclaredNamespace = {
  application: "agent-runtime",
  namespace: "agent-runtime-system",
  origin: "catalog",
  source: "component kore-agent-runtime in infra/catalog/components.yaml",
};

const goldenNamespace: DeclaredNamespace = {
  application: "undercurrent",
  namespace: "undercurrent--fixture",
  origin: "golden-path",
  source:
    "the golden path delivery of undercurrent, from its record in infra/services",
};

test("a catalog namespace must carry the admission label when imageInventory is enforce and no exemption lists it", () => {
  expect(
    admissionCheckOf(
      catalogNamespace,
      environmentOf({ imageInventory: "enforce" }),
    ),
  ).toEqual({ required: true });
});

test("a catalog namespace that enrollmentExemptions lists is noted, not required, under enforce", () => {
  expect(
    admissionCheckOf(
      catalogNamespace,
      environmentOf({
        imageInventory: "enforce",
        enrollmentExemptions: { "agent-runtime-system": "not signed yet" },
      }),
    ),
  ).toEqual({
    required: false,
    note: "agent-runtime-system is not checked for the image admission label, because imageInventory is enforce and enrollmentExemptions lists the namespace",
  });
});

test("a catalog namespace under audit is noted with the namespace and the mode", () => {
  expect(
    admissionCheckOf(
      catalogNamespace,
      environmentOf({ imageInventory: "audit" }),
    ),
  ).toEqual({
    required: false,
    note: "agent-runtime-system is not checked for the image admission label, because imageInventory is audit",
  });
});

test("a golden path namespace keeps the admission check whatever the mode", () => {
  expect(
    admissionCheckOf(
      goldenNamespace,
      environmentOf({ imageInventory: "audit" }),
    ),
  ).toEqual({ required: true });
});

test("the reference namespace keeps the admission check whatever the mode", () => {
  expect(
    admissionCheckOf(
      {
        application: "reference",
        namespace: "reference",
        origin: "reference",
        source: "the reference app's namespace in identity-live.ts",
      },
      environmentOf({ imageInventory: "audit" }),
    ),
  ).toEqual({ required: true });
});

test("an unset imageInventory is read as audit, and the reading says so", () => {
  expect(imageInventoryReading(environmentOf({}))).toEqual(
    "imageInventory of fixture is unset, so it reads as audit",
  );
  expect(
    imageInventoryReading(environmentOf({ imageInventory: "enforce" })),
  ).toEqual("imageInventory of fixture reads as enforce");
});
