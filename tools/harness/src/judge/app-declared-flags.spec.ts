import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import type { ChangedFile } from "./diff.js";
import { add, file } from "./tooling.fixtures.js";

const FLAG = "grants.a";
const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const OLD = "apps/grants/src/main/kotlin/dev/kore/grants/Old.kt";
const GATE = `@ConditionalOnProperty(name = ["${FLAG}"], havingValue = "true")`;

const sources = {
  declared: new Map([["grants", new Map([[FLAG, false]])]]),
  texts: new Map([[PATH, [GATE, "class Worker {", "}"].join("\n")]]),
};

const deleted = (path: string): ChangedFile => ({
  ...file(path, []),
  deleted: true,
});

describe("appDeclaredReadingOf reads no gate from a change that holds no app gate", () => {
  it("returns no reading when no changed file holds a gate", () => {
    expect(
      appDeclaredReadingOf([file("docs/notes.md", [[add("text")]])], [], {
        declared: new Map(),
        texts: new Map(),
      }),
    ).toBeUndefined();
  });
});

describe("appDeclaredReadingOf counts a gate the app declares false", () => {
  it("gives the gate's flag, file and line, and no refusal", () => {
    expect(
      appDeclaredReadingOf([file(PATH, [[add(GATE)]])], [], sources),
    ).toEqual({
      gates: [{ flag: FLAG, file: PATH, line: 1 }],
      refusals: [],
      reached: [],
    });
  });
});

describe("appDeclaredReadingOf refuses a deleted source file, named by its path", () => {
  it("names the deleted file in a refusal", () => {
    const reading = appDeclaredReadingOf(
      [file(PATH, [[add(GATE)]]), deleted(OLD)],
      [],
      sources,
    );
    expect(reading?.refusals).toContain(
      `${OLD} is a deleted source file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    );
  });
});
