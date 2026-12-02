import { expectTypeOf, test } from "vitest";
import type { ComponentKind, Phase, Repository } from "./types.js";

test("a component's release phase is one of the five phases the order is built from", () => {
  expectTypeOf<Phase>().toEqualTypeOf<
    "bootstrap" | "core" | "observability" | "configuration" | "enforcement"
  >();
});

test("a component is a helm chart, a local chart or a manifest, and nothing else", () => {
  expectTypeOf<ComponentKind>().toEqualTypeOf<
    "helm" | "local-chart" | "manifest"
  >();
});

test("a repository is read from a root directory, with its environment at a fixed field", () => {
  expectTypeOf<Repository["root"]>().toEqualTypeOf<string>();
  expectTypeOf<Repository["environment"]["registry"]>().toEqualTypeOf<{
    address: string;
  }>();
});
