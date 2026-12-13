import { expectTypeOf, test } from "vitest";
import type { GoldenPathIngressValues } from "./golden-path-ingress.js";

test("a golden-path ingress always names its platform domain and gateway class", () => {
  expectTypeOf<
    GoldenPathIngressValues["platformDomain"]
  >().toEqualTypeOf<string>();
  expectTypeOf<
    GoldenPathIngressValues["gatewayClassName"]
  >().toEqualTypeOf<string>();
});

test("the record organization host and the platform organization are optional, so an ingress without them stays valid", () => {
  expectTypeOf<
    GoldenPathIngressValues["recordOrganizationHost"]
  >().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<GoldenPathIngressValues["platformOrganization"]>().toEqualTypeOf<
    string | undefined
  >();
});
