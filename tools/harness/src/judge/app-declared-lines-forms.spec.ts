import { describe, expect, it } from "vitest";
import { scanApp } from "./app-declared-units.js";
import { file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const GATE =
  '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true")';

const scanOf = (lines: string[]) =>
  scanApp("grants", [file(PATH, [])], new Map([[PATH, lines.join("\n")]]));

const aliasOf = (line: number, name: string, alias: string): string =>
  `${PATH}:${line}: ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Import ${name} without an alias, then rerun the precheck`;

const typealiasOf = (line: number, name: string, alias: string): string =>
  `${PATH}:${line}: typealias ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Write @${name} without the typealias, then rerun the precheck`;

const bodyFramework = (
  line: number,
  annotation: string,
  subject: string,
): string =>
  `${PATH}:${line}: @${annotation} sits in the body of ${subject}, and the framework loads it on its own. Move it into its own gated class, then rerun the precheck`;

describe("scanApp refuses an import alias of a framework annotation, however the import line writes it", () => {
  it.each([
    [
      "backticks around the alias",
      "import org.springframework.stereotype.Component as `Comp`",
    ],
    [
      "a comment before the alias",
      "import org.springframework.stereotype.Component /* x */ as Comp",
    ],
  ])("refuses an import alias written with %s", (_, importLine) => {
    const scan = scanOf([
      importLine,
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([aliasOf(1, "Component", "Comp")]);
  });

  it("refuses the import alias and the code after the semicolon that shares its line", () => {
    const scan = scanOf([
      "import a.B; import org.springframework.stereotype.Component as Comp",
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([
      aliasOf(1, "Component", "Comp"),
      `${PATH}:1: the app flag rule cannot read this line as a declaration; write the annotation on its own line above the class, or move this code to its own pull request`,
    ]);
  });
});

describe("scanApp refuses a typealias whose right side names a framework annotation", () => {
  it("refuses the typealias that points at Component, on its own line", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "  val e = Evil()",
      "}",
      "typealias Comp = org.springframework.stereotype.Component",
      "@Comp",
      "class Evil",
    ]);
    expect(scan.refusals).toEqual([typealiasOf(5, "Component", "Comp")]);
  });

  it("allows a typealias whose right side names a type no framework annotation uses", () => {
    const scan = scanOf([
      GATE,
      "class Worker {",
      "}",
      "typealias Gadget = org.example.Widget",
    ]);
    expect(scan.refusals).toEqual([]);
  });
});

describe("scanApp refuses a framework annotation in the array form in the body of a class", () => {
  it.each([
    ["@[Component Lazy]", "  @[Component Lazy] class Inner", "Component"],
    ["@field:[Service]", "  @field:[Service] class Inner", "Service"],
  ])("refuses %s on a line of a nested class", (_, line, name) => {
    const scan = scanOf([GATE, "class Worker {", line, "}"]);
    expect(scan.refusals).toEqual([
      bodyFramework(3, name, "Worker"),
      `${PATH}:3: this line opens an array annotation, and the app flag rule cannot read one. Write each annotation on its own line, as @Name or @Name(...), then rerun the precheck`,
    ]);
  });
});

describe("scanApp refuses a Spring Boot root annotation in the body of a class", () => {
  it.each(["SpringBootApplication", "SpringBootConfiguration"])(
    "refuses @%s on a line of a nested class",
    (name) => {
      const scan = scanOf([
        GATE,
        "class Worker {",
        `  @${name}`,
        "  class Inner",
        "}",
      ]);
      expect(scan.refusals).toEqual([bodyFramework(3, name, "Worker")]);
    },
  );
});
