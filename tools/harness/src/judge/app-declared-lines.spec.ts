import { describe, expect, it } from "vitest";
import { scanApp } from "./app-declared-units.js";
import { file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const GATE =
  '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true")';

const cannotRead = (line: number): string =>
  `${PATH}:${line}: the app flag rule cannot read this line as a declaration; write the annotation on its own line above the class, or move this code to its own pull request`;

const bodyFramework = (line: number, annotation: string, subject: string) =>
  `${PATH}:${line}: @${annotation} sits in the body of ${subject}, and the framework loads it on its own. Move it into its own gated class, then rerun the precheck`;

const scanOf = (lines: string[]) =>
  scanApp("grants", [file(PATH, [])], new Map([[PATH, lines.join("\n")]]));

describe("scanApp refuses a line after a closed class that it cannot read as a declaration", () => {
  it.each([
    ["an annotation and a class on one line", "@Component class Evil {"],
    [
      "two annotations and a modifier on one line",
      "@Service @Order(1) internal class Evil {",
    ],
    [
      "a configuration annotation with arguments on one line",
      "@Configuration(proxyBeanMethods = false) class Evil {",
    ],
    ["a value class", "value class Evil(val s: String)"],
    ["a generic function", "fun <T> evil(t: T) { start() }"],
    ["an operator function", "operator fun Foo.plus(x: Int) = start()"],
  ])("refuses %s at the line after the closed class", (_, line) => {
    const scan = scanOf([GATE, "class Worker {", "}", line]);
    expect(scan.refusals).toContain(cannotRead(4));
  });

  it("refuses a class indented by one space after a closed class, and reads its annotation line as allowed", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      " @Component",
      " class Evil {",
      " }",
    ]);
    expect(scan.refusals).toEqual([cannotRead(5), cannotRead(6)]);
  });

  it("allows a class annotation on its own line above a class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "@Component",
      "class Evil {",
      "}",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp reads a slash-star inside a string as text, so the class after it is a unit", () => {
  it("keeps the classes after a string that holds a glob", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      '  val p = "/api/**"',
      "}",
      "@Component",
      "class Evil {",
      "}",
      "/** doc */",
    ]);
    expect(scan.units.map((unit) => unit.name)).toEqual(["Worker", "Evil"]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp refuses a framework annotation in the body of a class", () => {
  it("refuses @Component on a line of a nested class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @Component",
      "  class Inner {",
      "  }",
      "}",
    ]);
    expect(scan.refusals).toEqual([bodyFramework(3, "Component", "Worker")]);
  });

  it("refuses @Component written on the same line as a nested class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @Component class Inner",
      "}",
    ]);
    expect(scan.refusals).toEqual([bodyFramework(3, "Component", "Worker")]);
  });

  it("allows @Scheduled and @Bean on a member of the gated class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @Scheduled(fixedDelay = 1)",
      "  fun tick() {",
      "  }",
      "  @Bean",
      "  fun make(): Int = 1",
      "}",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp refuses a block comment that does not end", () => {
  it("names the line where the comment starts", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "/* open",
      "class Evil {",
    ]);
    expect(scan.refusals).toEqual([
      `${PATH}:4: a block comment starts here and does not end, so the app flag rule cannot read the code after it. Close the comment, then rerun the precheck`,
    ]);
  });
});
