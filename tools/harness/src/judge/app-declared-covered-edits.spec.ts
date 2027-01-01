import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import { add, del, file } from "./tooling.fixtures.js";

const WORKER = "grants.worker-identity.enabled";
const WORKER_GATE = `@ConditionalOnProperty(name = ["${WORKER}"], havingValue = "true")`;
const WORKER_CLASS = [WORKER_GATE, "class Worker {", "}"].join("\n");
const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const ENVIRONMENT = "infra/environments/nonprod/environment.yaml";
const ENVIRONMENT_FLAGS = "infra/environments/nonprod/flags/grants.json";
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

describe("appDeclaredReadingOf refuses each added default that is not false, however it is written", () => {
  it("refuses a default whose value is on the next line, a lone true value, null, 1 and True, and accepts false", () => {
    const refusalsOf = (lines: string[]) =>
      appDeclaredReadingOf(
        [
          file(PATH, [[add(WORKER_GATE)]]),
          file(OTHER_FLAGS, [lines.map((text) => add(text))]),
        ],
        [],
        sources,
      )?.refusals;
    const notFalse = (line: number, value: string) =>
      `${OTHER_FLAGS} sets a default to ${value} at line ${line}. A default of ${value} can turn its flag on, so set that default back to false there, then rerun the precheck`;
    expect([
      refusalsOf(['      "default":', "        true,"]),
      refusalsOf(["        true,"]),
      refusalsOf(['      "default": null,']),
      refusalsOf(['      "default": 1,']),
      refusalsOf(["    default: True"]),
      refusalsOf(['      "default": false,']),
    ]).toEqual([
      [
        `${OTHER_FLAGS} sets a default at line 1, and the value of that default is not shown false on the next line. Write the default on one line as "default": false, then rerun the precheck`,
      ],
      [
        `${OTHER_FLAGS} adds the value true at line 1, which can be a default that turns its flag on. Set that default back to false there, then rerun the precheck`,
      ],
      [notFalse(1, "null")],
      [notFalse(1, "1")],
      [notFalse(1, "True")],
      [],
    ]);
  });
});

describe("appDeclaredReadingOf refuses a gated class beside a removed entry in an environment flag file", () => {
  it("refuses the flag file as a changed behaviour file, so the removal cannot pass as no flag change", () => {
    const reading = appDeclaredReadingOf(
      [
        file(PATH, [[add(WORKER_GATE)]]),
        file(ENVIRONMENT_FLAGS, [
          [del('  "grants.worker-identity.enabled": false')],
        ]),
      ],
      [],
      sources,
    );
    expect(reading?.refusals).toEqual([
      `${ENVIRONMENT_FLAGS} is a changed behaviour file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    ]);
  });
});

describe("appDeclaredReadingOf refuses a gated class beside a deleted environment flag file", () => {
  it("refuses the deleted flag file as a deleted source file, so the deletion cannot pass as no flag change", () => {
    const deleted = {
      ...file(ENVIRONMENT_FLAGS, [
        [del('  "grants.worker-identity.enabled": false')],
      ]),
      deleted: true,
    };
    const reading = appDeclaredReadingOf(
      [file(PATH, [[add(WORKER_GATE)]]), deleted],
      [],
      sources,
    );
    expect(reading?.refusals).toEqual([
      `${ENVIRONMENT_FLAGS} is a deleted source file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    ]);
  });
});
