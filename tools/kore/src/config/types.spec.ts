import { expectTypeOf, test } from "vitest";
import type { BackupFacts, ComponentKind, Phase, Repository } from "./types.js";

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

test("a service's backup fact is its has-data answer, with the names of its backed-up databases as an optional list", () => {
  expectTypeOf<BackupFacts["services"][string]>().toEqualTypeOf<{
    hasData: boolean;
    backedUpDatabases?: readonly string[] | undefined;
  }>();
});

test("a repository is read from a root directory, with its environment at a fixed field", () => {
  expectTypeOf<Repository["root"]>().toEqualTypeOf<string>();
  expectTypeOf<Repository["environment"]["registry"]>().toEqualTypeOf<{
    address: string;
  }>();
});
