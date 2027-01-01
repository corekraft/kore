import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import { add, file } from "./tooling.fixtures.js";

const WORKER = "grants.worker-identity.enabled";
const WORKER_GATE = `@ConditionalOnProperty(name = ["${WORKER}"], havingValue = "true")`;
const WORKER_CLASS = [WORKER_GATE, "class Worker {", "}"].join("\n");
const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const ENVIRONMENT = "infra/environments/nonprod/environment.yaml";
const OTHER_FLAGS = "apps/other/flags.yaml";

const sources = {
  declared: new Map([["grants", new Map([[WORKER, false]])]]),
  texts: new Map([[PATH, WORKER_CLASS]]),
};

describe("appDeclaredReadingOf refuses a gated class beside an edit to an environment file", () => {
  it("refuses the environment file as a change the rule does not cover, and keeps the gate", () => {
    const reading = appDeclaredReadingOf(
      [
        file(PATH, [[add(WORKER_GATE)]]),
        file(ENVIRONMENT, [[add("  nodeCount: 3")]]),
      ],
      [],
      sources,
    );
    expect(reading).toEqual({
      gates: [{ flag: WORKER, file: PATH, line: 1 }],
      refusals: [
        `${ENVIRONMENT} is a changed behaviour file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
      ],
      reached: [],
    });
  });
});

describe("appDeclaredReadingOf refuses a flags file that sets a default to true beside a gated class", () => {
  it("refuses the added default true line in another app's flags file, and names its line", () => {
    const reading = appDeclaredReadingOf(
      [
        file(PATH, [[add(WORKER_GATE)]]),
        file(OTHER_FLAGS, [[add('      "default": true,')]]),
      ],
      [],
      sources,
    );
    expect(reading?.refusals).toEqual([
      `${OTHER_FLAGS} sets a default to true at line 1. A default of true turns its flag on, so set that default back to false there, then rerun the precheck`,
    ]);
  });
});
