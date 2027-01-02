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

const inValue = (line: number, declared: number): string =>
  `${PATH}:${line}: a declaration or annotation sits in the value that starts at line ${declared}, and the app flag rule cannot read it there. Move it out of that value onto its own line at column 1, then rerun the precheck`;

const aliasOf = (line: number, name: string, alias: string): string =>
  `${PATH}:${line}: ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Import ${name} without an alias, then rerun the precheck`;

describe("scanApp reads the indented lines below a top-level value that ends with =", () => {
  it("keeps a continuation line in the value's unit and refuses nothing", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID_FORM",
      "}",
      "private val ID_FORM =",
      '    Regex("wid-")',
    ]);
    expect(scan.refusals).toEqual([]);
    expect(scan.units.find((unit) => unit.name === "ID_FORM")?.end).toBe(6);
  });

  it("ends the value's unit at the first blank line", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "private val ID_FORM =",
      '    Regex("wid-")',
      "",
      "val other = 1",
    ]);
    expect(scan.units.find((unit) => unit.name === "ID_FORM")?.end).toBe(5);
    expect(scan.refusals).toEqual([]);
  });

  it("accepts an anonymous object inside a continuation", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "private val ID_FORM =",
      "    object : Runnable {",
      "    }",
    ]);
    expect(scan.refusals).toEqual([]);
  });

  it.each([
    ["an annotation", "    @Lazy"],
    ["a named class", "    class Evil {"],
    ["a named interface", "    interface Evil"],
    ["a named object", "    object Evil {"],
    ["a named function", "    fun evil() = start()"],
    ["a value", "    val x = 1"],
    ["a variable", "    var x = 1"],
  ])("refuses %s that starts a continuation line", (_, line) => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "private val ID_FORM =",
      line,
    ]);
    expect(scan.refusals).toEqual([inValue(5, 4)]);
  });

  it("refuses an annotation and a class that follow an anonymous object in a continuation", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val a = ID_FORM",
      "}",
      "private val ID_FORM =",
      "    object : Runnable {",
      "    }",
      " @Component",
      " class Evil",
    ]);
    expect(scan.refusals).toContain(inValue(8, 5));
  });
});

describe("scanApp reads a framework annotation on the declaration line of a gated class", () => {
  it("refuses @Component that follows a nested class on the declaration line", () => {
    const scan = scanOf([GATE, "class Worker { @Component class Evil }"]);
    expect(scan.refusals).toEqual([bodyFramework(2, "Component", "Worker")]);
  });

  it("refuses @Component that follows a closed class and a semicolon on the declaration line", () => {
    const scan = scanOf([GATE, "class Worker { }; @Component class Evil { }"]);
    expect(scan.refusals).toEqual([
      bodyFramework(2, "Component", "Worker"),
      cannotRead(2),
    ]);
  });
});

describe("scanApp refuses a framework annotation written with its package prefix in the body of a class", () => {
  it("refuses @org.springframework.stereotype.Component on a line of a nested class", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  @org.springframework.stereotype.Component",
      "  class Inner",
      "}",
    ]);
    expect(scan.refusals).toEqual([bodyFramework(3, "Component", "Worker")]);
  });
});

describe("scanApp refuses an import that renames a framework annotation, on the import line", () => {
  it("refuses the import that renames Component, though the class that uses the alias is on other lines", () => {
    const scan = scanOf([
      "import org.springframework.stereotype.Component as Comp",
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([aliasOf(1, "Component", "Comp")]);
  });

  it("allows an import that renames a name no framework annotation uses", () => {
    const scan = scanOf([
      "import org.example.Widget as Gadget",
      GATE,
      "class Worker {",
      "}",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});
