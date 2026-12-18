import { describe, expect, it } from "vitest";
import { appGates } from "./app-gate.js";
import { offEverywhere } from "./upstream-gate.js";
import { add, file } from "./tooling.fixtures.js";

const FLAGGER = "apps/flagger/src/FlagService.kt";
const FLAGGER_STORE = "apps/flagger/src/Store.kt";
const HARNESS_SOURCE = "tools/harness/src/judge/app-gate.ts";
const HARNESS_SPEC = "tools/harness/src/judge/app-gate.spec.ts";
const DOCS = "docs/notes.md";

const GATES = new Map([["flag-service", ["apps/flagger/**"]]]);
const OFF = offEverywhere([{ features: { "flag-service": false } }]);

describe("appGates names the flag that gates a change only under its folder", () => {
  it("names the flag when every changed file sits under its off glob", () => {
    const changed = [
      file(FLAGGER, [[add("fun start() {}")]]),
      file(FLAGGER_STORE),
    ];
    expect(appGates(changed, GATES, OFF)).toEqual(["flag-service"]);
  });

  it("is empty when one changed source file sits outside every glob", () => {
    const changed = [file(FLAGGER), file(HARNESS_SOURCE)];
    expect(appGates(changed, GATES, OFF)).toEqual([]);
  });

  it("is empty when the flag is on in one overlay", () => {
    const onInOne = offEverywhere([
      { features: { "flag-service": false } },
      { features: { "flag-service": true } },
    ]);
    const changed = [file(FLAGGER), file(FLAGGER_STORE)];
    expect(appGates(changed, GATES, onInOne)).toEqual([]);
  });

  it("ignores a test file and a markdown file outside the folder", () => {
    const changed = [file(FLAGGER), file(HARNESS_SPEC), file(DOCS)];
    expect(appGates(changed, GATES, OFF)).toEqual(["flag-service"]);
  });

  it("is empty when a file is renamed out of the folder, or when only tests and docs change", () => {
    const renamedOut = [file("tools/harness/src/judge/moved.ts", [], FLAGGER)];
    expect(appGates(renamedOut, GATES, OFF)).toEqual([]);

    const testsAndDocs = [file(HARNESS_SPEC), file(DOCS)];
    expect(appGates(testsAndDocs, GATES, OFF)).toEqual([]);
  });

  it("is empty when the change edits the catalog that holds the gate", () => {
    const changed = [file(FLAGGER), file("infra/catalog/flags.yaml")];
    expect(appGates(changed, GATES, OFF)).toEqual([]);
  });

  it("is empty when the change edits a chart under an app", () => {
    const changed = [
      file(FLAGGER),
      file("apps/flagger/charts/flagger/values.yaml"),
    ];
    expect(appGates(changed, GATES, OFF)).toEqual([]);
  });
});
