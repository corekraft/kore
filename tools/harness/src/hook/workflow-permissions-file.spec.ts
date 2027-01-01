import { describe, expect, it } from "vitest";
import { readonly } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const HIDDEN_CHAR = (file: string, line: number, code: string) =>
  `${file}: line ${line} holds the character ${code}, which another YAML parser can read as a line break or hide; remove it`;

const codePoint = (point: number) =>
  `U+${point.toString(16).toUpperCase().padStart(4, "0")}`;

describe("permissionProblems: hidden characters", () => {
  const base = readonly("ci.yml")["ci.yml"] ?? "";
  const withHidden = (character: string) =>
    base.replace(
      "  contents: read\njobs:",
      `  contents${character}: read\njobs:`,
    );

  it.each([
    ["a lone carriage return", "\r", 0x0d],
    ["U+0085", "\u0085", 0x85],
    ["U+2028", "\u2028", 0x2028],
    ["U+2029", "\u2029", 0x2029],
    ["U+007F", "\u007f", 0x7f],
    ["U+FEFF after the first character", "\ufeff", 0xfeff],
  ])("refuses %s on line 5 before the parse", (_label, character, point) => {
    expect(permissionProblems({ "ci.yml": withHidden(character) })).toEqual([
      HIDDEN_CHAR("ci.yml", 5, codePoint(point)),
    ]);
  });

  const controls = Array.from({ length: 0x20 }, (_, point) => point).filter(
    (point) => ![0x09, 0x0a, 0x0d].includes(point),
  );
  it.each(controls)(
    "refuses control character U+%s on line 5 before the parse",
    (point) => {
      expect(
        permissionProblems({
          "ci.yml": withHidden(String.fromCharCode(point)),
        }),
      ).toEqual([HIDDEN_CHAR("ci.yml", 5, codePoint(point))]);
    },
  );

  it("refuses a hidden character before a parse error, judging the parse not at all", () => {
    const text = withHidden("\u0085").replace(
      "jobs:\n",
      "jobs:\n  build: {}\n",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      HIDDEN_CHAR("ci.yml", 5, "U+0085"),
    ]);
  });

  it("keeps a tab inside a quoted value", () => {
    const text = base.replace("name: x", 'name: "a\tb"');
    expect(permissionProblems({ "ci.yml": text })).toEqual([]);
  });

  it("keeps CRLF line endings", () => {
    const text = base.replace(/\n/g, "\r\n");
    expect(permissionProblems({ "ci.yml": text })).toEqual([]);
  });

  it("keeps U+FEFF as the first character", () => {
    expect(permissionProblems({ "ci.yml": `\ufeff${base}` })).toEqual([]);
  });
});

describe("permissionProblems: YAML directives", () => {
  const base = readonly("ci.yml")["ci.yml"] ?? "";
  const directive = (line: string) =>
    `ci.yml: a YAML directive changes how the file is read; remove the line ${line}`;

  it("refuses a %YAML directive before the document", () => {
    expect(permissionProblems({ "ci.yml": `%YAML 1.2\n---\n${base}` })).toEqual(
      [directive("%YAML 1.2")],
    );
  });

  it("refuses each directive line before the document", () => {
    const text = `%YAML 1.2\n%TAG !e! tag:example.com,2000:\n---\n${base}`;
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      directive("%YAML 1.2"),
      directive("%TAG !e! tag:example.com,2000:"),
    ]);
  });

  it("keeps a percent sign that does not start a line", () => {
    const text = base.replace("name: x", 'name: "50%"');
    expect(permissionProblems({ "ci.yml": text })).toEqual([]);
  });
});
