import { expectTypeOf, test } from "vitest";
import type { ApplicationValues } from "./application-values-type.js";

test("an environment may list values files for named applications and may leave the map out", () => {
  const empty: ApplicationValues = {};
  const listed: ApplicationValues = {
    applicationValues: {
      grants: ["infra/environments/local/values/grants.yaml"],
    },
  };
  expectTypeOf(empty.applicationValues).toEqualTypeOf<
    Record<string, string[]> | undefined
  >();
  expectTypeOf(listed.applicationValues).toEqualTypeOf<
    Record<string, string[]> | undefined
  >();
});

test("each named application's values are a list of strings, so a bare path or another value type is refused", () => {
  expectTypeOf<ApplicationValues>().toEqualTypeOf<{
    applicationValues?: Record<string, string[]>;
  }>();
  expectTypeOf<{
    applicationValues: { grants: string };
  }>().not.toMatchTypeOf<ApplicationValues>();
  expectTypeOf<{
    applicationValues: { grants: number[] };
  }>().not.toMatchTypeOf<ApplicationValues>();
});
