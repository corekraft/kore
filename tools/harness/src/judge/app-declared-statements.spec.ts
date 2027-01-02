import { describe, expect, it } from "vitest";
import {
  arrayAnnotation,
  maskLiterals,
  statementFindings,
} from "./app-declared-statements.js";

describe("maskLiterals blanks the text of a literal and keeps the code around it", () => {
  it("blanks a double-quoted string that holds a semicolon and a class word", () => {
    expect(maskLiterals('val a = "x; y"')).toBe(`val a = ${" ".repeat(6)}`);
  });

  it("blanks an escaped quote inside a double-quoted string", () => {
    expect(maskLiterals('x = "a\\"b" + 1')).toBe(`x = ${" ".repeat(6)} + 1`);
  });

  it("blanks a raw string across lines and keeps each newline", () => {
    expect(maskLiterals('a = """x\ny"""')).toBe(
      `a = ${" ".repeat(4)}\n${" ".repeat(4)}`,
    );
  });
});

describe("statementFindings reports a line with code after a top-level semicolon", () => {
  it("reports the line of a class that follows a semicolon at the top level", () => {
    expect(statementFindings("class A {}; class B {}")).toEqual({
      arrays: [],
      unreadable: [1],
    });
  });

  it("reports nothing for a semicolon that ends a top-level line", () => {
    expect(statementFindings("val a = 1;\nval b = 2;")).toEqual({
      arrays: [],
      unreadable: [],
    });
  });

  it("reports nothing for semicolons inside a class body", () => {
    expect(statementFindings("class A {\n  val a = 1; val b = 2\n}")).toEqual({
      arrays: [],
      unreadable: [],
    });
  });

  it("reports nothing for a semicolon inside a string at the top level", () => {
    expect(statementFindings('val a = "x; class B"')).toEqual({
      arrays: [],
      unreadable: [],
    });
  });
});

describe("statementFindings reports a declaration after a closing curly bracket at the top level", () => {
  it("reports the line of a class that follows a closed class on the same line", () => {
    expect(statementFindings("class A {} class B {}")).toEqual({
      arrays: [],
      unreadable: [1],
    });
  });

  it("reports nothing for a call chain with a lambda after a closing bracket", () => {
    expect(statementFindings("val x = listOf(1).map { it }.toSet()")).toEqual({
      arrays: [],
      unreadable: [],
    });
  });

  it("reports nothing for a member declared after a closing bracket inside a class body", () => {
    expect(
      statementFindings("class A {\n  fun go() {} fun more() = 1\n}"),
    ).toEqual({ arrays: [], unreadable: [] });
  });
});

describe("statementFindings reports each line that opens an array annotation", () => {
  it("reports the lines that open an array annotation with a name or a use-site target", () => {
    expect(statementFindings("@[Scheduled]\nfun a() {}\n  @x:[Lazy]")).toEqual({
      arrays: [1, 3],
      unreadable: [],
    });
  });

  it("reports nothing for the bracket characters inside a string", () => {
    expect(statementFindings('val s = "@[x]"')).toEqual({
      arrays: [],
      unreadable: [],
    });
  });
});

describe("arrayAnnotation names the line and the form to write instead", () => {
  it("states the refusal for a line that opens an array annotation", () => {
    expect(arrayAnnotation("apps/x/A.kt", 3)).toBe(
      "apps/x/A.kt:3: this line opens an array annotation, and the app flag rule cannot read one. Write each annotation on its own line, as @Name or @Name(...), then rerun the precheck",
    );
  });
});
