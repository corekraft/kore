import { describe, expect, it } from "vitest";
import {
  placeUnits,
  scanApp,
  type AppScan,
  type Unit,
} from "./app-declared-units.js";
import { FRAMEWORK_NAMES } from "./app-declared-lines.js";
import { file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const FLAG = "grants.a";
const GATE = `@ConditionalOnProperty(name = ["${FLAG}"], havingValue = "true")`;

const scanOf = (body: string): AppScan =>
  scanApp("grants", [file(PATH, [])], new Map([[PATH, body]]));

const unitNamed = (scan: AppScan, name: string): Unit => {
  const unit = scan.units.find((u) => u.name === name);
  if (unit === undefined) {
    throw new Error(`no unit named ${name} in the scan`);
  }
  return unit;
};

describe("placeUnits puts a gate on the class it stands on", () => {
  const body = [
    "package dev.kore.grants",
    "",
    "class Ungated {",
    "}",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Int = 1",
    "}",
  ].join("\n");

  it("places the gate on the class after it, and leaves the class before it ungated", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.has(unitNamed(scan, "Gated").key)).toBe(true);
    expect(placed.has(unitNamed(scan, "Ungated").key)).toBe(false);
  });
});

describe("placeUnits reaches a class that a gated class names, and gives the line that names it", () => {
  const body = [
    "package dev.kore.grants",
    "",
    "class Ungated {",
    "}",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Ungated = Ungated()",
    "}",
  ].join("\n");

  it("places the named class with the gated class's line as its reference", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "Ungated").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
  });
});

describe("placeUnits gives each private top-level value its own unit", () => {
  const body = [
    "package dev.kore.grants",
    "",
    'private const val BEARER = "Bearer "',
    "private val MAX: Int = 24",
    "",
    GATE,
    "class Gated {",
    "    fun make(): String = BEARER + MAX",
    "}",
  ].join("\n");

  it("places each private value the gated class names, with the gated class's line as its reference", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "BEARER").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
    expect(placed.get(unitNamed(scan, "MAX").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
  });
});

describe("placeUnits gives a top-level value and a top-level arrow function their own units", () => {
  const body = [
    "package dev.kore.grants",
    "",
    "val shared = 1",
    "const handler = (x: number) => x + 1",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Int = shared + handler(1)",
    "}",
  ].join("\n");

  it("places the top-level value that the gated class names, with the gated class's line as its reference", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "shared").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
  });

  it("places the top-level arrow function that the gated class names, with the same line as its reference", () => {
    const scan = scanOf(body);
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "handler").key)?.reached).toEqual({
      file: PATH,
      line: 8,
    });
  });
});

describe("placeUnits places a class whose gate sits between other annotations", () => {
  it("places the class that carries the gate between an annotation above and one below it", () => {
    const body = [
      "package dev.kore.grants",
      "",
      '@Suppress("unused")',
      GATE,
      '@Deprecated("kept for the worker")',
      "class Gated {",
      "}",
    ].join("\n");
    const scan = scanOf(body);
    expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Gated").key)).toBe(true);
  });
});

describe("placeUnits places no class whose only gate is a branch or a member", () => {
  it("leaves a class unplaced when the flag is only a branch condition inside it", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "class Worker {",
      '    if (flags.isEnabled("grants.a")) start()',
      "}",
    ].join("\n");
    const scan = scanOf(body);
    expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Worker").key)).toBe(
      false,
    );
  });

  it("leaves a class unplaced when the gate annotation sits on one of its members", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "class Worker {",
      `    ${GATE}`,
      "    fun start(): Int = 1",
      "}",
    ].join("\n");
    const scan = scanOf(body);
    expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Worker").key)).toBe(
      false,
    );
  });
});

describe("scanApp marks each name of the framework list as a framework-loaded class", () => {
  it.each(FRAMEWORK_NAMES)(
    "marks a class that @%s loads as framework-loaded",
    (annotation) => {
      const scan = scanOf(
        [
          "package dev.kore.grants",
          "",
          `@${annotation}`,
          "class Helper {",
          "}",
        ].join("\n"),
      );
      expect(unitNamed(scan, "Helper").framework).toBe(true);
    },
  );
});

describe("placeUnits places no framework-loaded class by reference", () => {
  it.each(FRAMEWORK_NAMES)(
    "leaves a @%s class unplaced when a gated class names it",
    (annotation) => {
      const body = [
        "package dev.kore.grants",
        "",
        `@${annotation}`,
        "class Helper {",
        "}",
        "",
        GATE,
        "class Gated {",
        "    fun make(): Helper = Helper()",
        "}",
      ].join("\n");
      const scan = scanOf(body);
      expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Helper").key)).toBe(
        false,
      );
    },
  );

  it("places a framework-loaded class that carries its own gate", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "@Service",
      GATE,
      "class Helper {",
      "}",
    ].join("\n");
    const scan = scanOf(body);
    expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Helper").key)).toBe(
      true,
    );
  });
});

describe("scanApp reads a framework annotation with its package prefix as a framework annotation", () => {
  const QUALIFIED = "@org.springframework.stereotype.Component";

  it("marks a class that a package-prefixed framework annotation loads as framework-loaded", () => {
    const scan = scanOf(
      ["package dev.kore.grants", "", QUALIFIED, "class Helper {", "}"].join(
        "\n",
      ),
    );
    expect(unitNamed(scan, "Helper").framework).toBe(true);
  });

  it("leaves a package-prefixed framework class unplaced when a gated class names it", () => {
    const scan = scanOf(
      [
        "package dev.kore.grants",
        "",
        QUALIFIED,
        "class Helper {",
        "}",
        "",
        GATE,
        "class Gated {",
        "    fun make(): Helper = Helper()",
        "}",
      ].join("\n"),
    );
    expect(placeUnits(FLAG, scan).has(unitNamed(scan, "Helper").key)).toBe(
      false,
    );
  });
});

describe("placeUnits counts a reference only from a unit of the same language family", () => {
  const TS_PATH = "apps/grants/src/main/web/limits.ts";
  const JAVA_PATH = "apps/grants/src/main/java/dev/kore/grants/Helper.java";
  const kotlinBody = [
    "package dev.kore.grants",
    "",
    GATE,
    "class Gated {",
    "    fun make(): Int = sharedLimit()",
    "}",
  ].join("\n");

  it("leaves a TypeScript unit unplaced when only a gated Kotlin class names the same word", () => {
    const scan = scanApp(
      "grants",
      [file(PATH, []), file(TS_PATH, [])],
      new Map([
        [PATH, kotlinBody],
        [TS_PATH, "export const sharedLimit = 24\n"],
      ]),
    );
    const placed = placeUnits(FLAG, scan);
    expect(placed.has(unitNamed(scan, "sharedLimit").key)).toBe(false);
  });

  it("places a Java class that a gated Kotlin class names, since Kotlin and Java are one family", () => {
    const scan = scanApp(
      "grants",
      [file(PATH, []), file(JAVA_PATH, [])],
      new Map([
        [PATH, kotlinBody.replace("sharedLimit()", "Helper()")],
        [JAVA_PATH, "package dev.kore.grants;\n\npublic class Helper {\n}\n"],
      ]),
    );
    const placed = placeUnits(FLAG, scan);
    expect(placed.get(unitNamed(scan, "Helper").key)?.reached).toEqual({
      file: PATH,
      line: 5,
    });
  });
});
