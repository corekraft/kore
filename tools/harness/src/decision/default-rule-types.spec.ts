import { describe, expectTypeOf, it } from "vitest";
import type { DefaultOutcome } from "./default-rule-types.js";

describe("the outcomes of the default rule", () => {
  it("names the models to avoid on an advisor-challenger outcome only", () => {
    type WithModels = Extract<
      DefaultOutcome,
      { readonly avoidModels: readonly string[] }
    >;
    expectTypeOf<WithModels["outcome"]>().toEqualTypeOf<"advisor-challenger">();
  });

  it("names the chosen option on a default outcome only", () => {
    type WithOption = Extract<DefaultOutcome, { readonly option: string }>;
    expectTypeOf<WithOption["outcome"]>().toEqualTypeOf<"default">();
  });
});
