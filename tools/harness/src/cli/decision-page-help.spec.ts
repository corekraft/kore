import { describe, expect, it } from "vitest";
import { pageHelp } from "./decision-page-help.js";

const PAGE_START = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`;

describe("the decision page help record", () => {
  it("shows the exact start the page must begin with, the doctype through the policy meta", () => {
    expect(pageHelp.purpose).toContain(PAGE_START);
  });

  it("names the required start in the refusal that the start rule raises", () => {
    expect(pageHelp.exits[1]?.meaning).toMatch(/required start/);
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(pageHelp.purpose.trim()).not.toBe("");
    expect(pageHelp.when.trim()).not.toBe("");
    expect(pageHelp.whenNot.trim()).not.toBe("");
  });

  it("names both the check and the publish action in its purpose", () => {
    expect(pageHelp.purpose).toMatch(/\bcheck\b/);
    expect(pageHelp.purpose).toMatch(/\bpublish\b/);
  });

  it("names the three link forms the check accepts, and no other", () => {
    expect(pageHelp.purpose).toMatch(/in-page anchor/);
    expect(pageHelp.purpose).toMatch(/issue or pull request/);
    expect(pageHelp.purpose).toMatch(
      /markdown file under docs\/ on its main branch/,
    );
    expect(pageHelp.exits[1]?.meaning).toMatch(/not one of the three forms/);
  });

  it("says attributes are an allow-list, so an unknown or future attribute is refused", () => {
    expect(pageHelp.purpose).toMatch(/allow-list/);
    expect(pageHelp.purpose).toMatch(/attribute/);
    expect(pageHelp.purpose).toMatch(/unknown or future attribute/);
  });

  it("names check and publish as the operand, and says to give exactly one", () => {
    expect(pageHelp.operand).toMatch(/\bcheck\b/);
    expect(pageHelp.operand).toMatch(/\bpublish\b/);
    expect(pageHelp.operand).toMatch(/exactly one/);
  });

  it("names the issue and file flags, each with a description", () => {
    expect(Object.keys(pageHelp.flags).sort()).toEqual(["file", "issue"]);
    expect(pageHelp.flags.issue?.trim()).toBeTruthy();
    expect(pageHelp.flags.file?.trim()).toBeTruthy();
  });

  it("says the issue flag is the owner item's issue number, and the file flag is the page's HTML file", () => {
    expect(pageHelp.flags.issue).toMatch(/issue number/);
    expect(pageHelp.flags.file).toMatch(/HTML file/);
  });
});

describe("the decision page help examples, exits and effects", () => {
  it("gives a check example that passes both --issue and --file", () => {
    const example = pageHelp.examples.find((item) =>
      item.command.includes("decision page check"),
    );
    expect(example?.command).toMatch(/--issue \d+/);
    expect(example?.command).toMatch(/--file \S+/);
    expect(example?.shows.trim()).not.toBe("");
  });

  it("gives a publish example that passes both --issue and --file", () => {
    const example = pageHelp.examples.find((item) =>
      item.command.includes("decision page publish"),
    );
    expect(example?.command).toMatch(/--issue \d+/);
    expect(example?.command).toMatch(/--file \S+/);
    expect(example?.shows.trim()).not.toBe("");
  });

  it("gives examples that all start with harness decision page", () => {
    for (const example of pageHelp.examples) {
      expect(example.command.startsWith("harness decision page ")).toBe(true);
    }
  });

  it("lists exits 0, 1 and 2, each once, with a meaning", () => {
    expect(pageHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of pageHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("gives the exact Content-Security-Policy meta every page carries, and says the check refuses a page without it", () => {
    expect(pageHelp.purpose).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
    );
    expect(pageHelp.purpose).toMatch(/Content-Security-Policy/);
  });

  it("says the policy meta is the last tag of the start, after the doctype, html, head and the meta pair", () => {
    expect(pageHelp.purpose).toMatch(/the last tag of that start/);
    expect(pageHelp.purpose).toMatch(
      /charset and viewport metas \(each at most once, either order\)/,
    );
    expect(pageHelp.purpose).toMatch(/The doctype comes first/);
  });

  it("names each start the check refuses: an element or text before head, a comment, a second start tag, and a missing doctype, html or head", () => {
    expect(pageHelp.purpose).toMatch(
      /Any other element, text, comment, second doctype/,
    );
    expect(pageHelp.purpose).toMatch(/a second body, head or html start tag/);
    expect(pageHelp.purpose).toMatch(/between <\/head> and <body>/);
    expect(pageHelp.purpose).toMatch(/a missing doctype, html or head/);
  });

  it("says css comments are refused, since a page needs none", () => {
    expect(pageHelp.purpose).toMatch(/css comment/);
  });

  it("says a page with a < inside an attribute, a comment or a declaration is refused", () => {
    expect(pageHelp.purpose).toMatch(/comment, declaration/);
  });

  it("says a usage error, including an operand that is neither check nor publish, exits 2", () => {
    const two = pageHelp.exits.find((exit) => exit.code === 2);
    expect(two?.meaning).toMatch(/usage error/);
    expect(two?.meaning).toMatch(/not check or publish/);
  });

  it("says its effects are a mutation, and that check writes nothing", () => {
    expect(pageHelp.effects.kind).toBe("mutates");
    expect(pageHelp.effects.detail).toMatch(/check writes nothing/);
  });
});
