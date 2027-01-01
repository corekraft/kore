import { describe, expect, it } from "vitest";
import { scanApp } from "./app-declared-units.js";
import { file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const GATE =
  '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true")';

const cannotRead = (line: number): string =>
  `${PATH}:${line}: the app flag rule cannot read this line as a declaration; write the annotation on its own line above the class, or move this code to its own pull request`;

const arrayAnnotation = (line: number): string =>
  `${PATH}:${line}: this line opens an array annotation, and the app flag rule cannot read one. Write each annotation on its own line, as @Name or @Name(...), then rerun the precheck`;

const typealiasFramework = (
  line: number,
  name: string,
  alias: string,
): string =>
  `${PATH}:${line}: typealias ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Write @${name} without the typealias, then rerun the precheck`;

const scanOf = (lines: string[]) =>
  scanApp("grants", [file(PATH, [])], new Map([[PATH, lines.join("\n")]]));

describe("scanApp refuses each line that opens an array annotation", () => {
  it("refuses an array annotation with a name on a member of an ungated class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "class Evil {",
      "  @[Scheduled(fixedRate = 1)]",
      "  fun go() {}",
      "}",
    ]);
    expect(scan.refusals).toEqual([arrayAnnotation(5)]);
  });

  it("refuses the line that opens an array annotation when its name is on the next line", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @[",
      "  Component Lazy] class Inner",
      "}",
    ]);
    expect(scan.refusals).toEqual([arrayAnnotation(3)]);
  });

  it("refuses an array annotation with a use-site target on a member", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @x:[Scheduled]",
      "  fun go() {}",
      "}",
    ]);
    expect(scan.refusals).toEqual([arrayAnnotation(3)]);
  });

  it("refuses an array annotation with a space after the use-site colon", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @field: [Scheduled]",
      "  val x = 1",
      "}",
    ]);
    expect(scan.refusals).toEqual([arrayAnnotation(3)]);
  });
});

describe("scanApp refuses a typealias whose target is a framework annotation in backticks", () => {
  it("refuses the typealias line and names the framework annotation", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "typealias Comp = org.springframework.stereotype.`Component`",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([typealiasFramework(5, "Component", "Comp")]);
  });

  it("refuses a typealias whose target has backticks on each part", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "typealias Comp = `org`.`springframework`.`stereotype`.`Component`",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([typealiasFramework(5, "Component", "Comp")]);
  });

  it("allows a typealias whose backticked target is not a framework annotation", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "typealias Handlers = `Map`<String, Service>",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp refuses a declaration that follows another declaration on the same line", () => {
  it("refuses a class that follows a class with no semicolon between them", () => {
    const scan = scanOf([GATE, "class Worker class Extra"]);
    expect(scan.refusals).toEqual([cannotRead(2)]);
  });
});

describe("scanApp refuses code after a semicolon outside brackets and strings", () => {
  it("refuses a class after a semicolon at the top level", () => {
    const scan = scanOf([GATE, "class Worker {}; class Extra {}"]);
    expect(scan.refusals).toEqual([cannotRead(2)]);
  });

  it("refuses a function after a semicolon that follows a top-level value", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID",
      "}",
      "val ID = 1; fun evil() = 2",
    ]);
    expect(scan.refusals).toEqual([cannotRead(5)]);
  });

  it("allows a semicolon at the end of a top-level line", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID",
      "}",
      "val ID = 1;",
    ]);
    expect(scan.refusals).toEqual([]);
  });

  it("allows semicolons inside a class body", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = 1; val b = 2",
      "}",
      "class Other { val c = 3; val d = 4 }",
    ]);
    expect(scan.refusals).toEqual([]);
  });

  it("allows a semicolon inside a string at the top level", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID",
      "}",
      'val ID = "a; class B"',
    ]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp refuses a declaration or an annotation after a closing curly bracket", () => {
  it("refuses a class after the closing bracket of a class on the closing line", () => {
    const scan = scanOf([GATE, "class Worker {", "} class Extra {}"]);
    expect(scan.refusals).toEqual([cannotRead(3)]);
  });

  it("refuses an annotation after the closing bracket of a class on the closing line", () => {
    const scan = scanOf([GATE, "class Worker {", "} @Order(1) class Evil"]);
    expect(scan.refusals).toEqual([cannotRead(3)]);
  });

  it("allows a call chain with a lambda after a closing bracket", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID",
      "}",
      'val ID = listOf("a").map { it.trim() }.toSet()',
    ]);
    expect(scan.refusals).toEqual([]);
  });

  it("allows a member declared after a closing bracket inside the class body", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  fun go() {} fun more() = 1",
      "}",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});
