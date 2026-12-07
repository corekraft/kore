import { describe, expect, it } from "vitest";
import { pageHelp } from "./decision-page-help.js";

describe("the decision page help record", () => {
  it("names check, render and publish in its purpose", () => {
    expect(pageHelp.purpose).toMatch(/\bcheck\b/);
    expect(pageHelp.purpose).toMatch(/\brender\b/);
    expect(pageHelp.purpose).toMatch(/\bpublish\b/);
  });

  it("says the author writes JSON and one renderer escapes every value", () => {
    expect(pageHelp.purpose).toMatch(/JSON/);
    expect(pageHelp.purpose).toMatch(/one renderer escapes every value/);
  });

  it("says research that is pending cannot publish", () => {
    expect(pageHelp.purpose).toMatch(/pending is refused/);
  });

  it("says only an unproven finding takes settledBy, which names the live run", () => {
    expect(pageHelp.purpose).toContain(
      "an unproven finding needs settledBy, a label and an https url of the open issue that schedules the live run that settles it, and no other result takes it",
    );
  });

  it("says publish refuses a bad settledBy issue and scans for secrets", () => {
    expect(pageHelp.purpose).toContain(
      "refuses one that is not open, does not exist, is a pull request or is the page's own issue",
    );
    expect(pageHelp.purpose).toContain("pinned secret scanner (trufflehog)");
    expect(pageHelp.exits[1]?.meaning).toContain("the secret scan flagged");
  });

  it("says the first box of a panel takes no linkLabel and names the optional bill", () => {
    expect(pageHelp.purpose).toContain(
      "the first box of a panel takes no linkLabel",
    );
    expect(pageHelp.purpose).not.toMatch(/box id/);
    expect(pageHelp.purpose).toContain("bill");
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(pageHelp.when.trim()).not.toBe("");
    expect(pageHelp.whenNot.trim()).not.toBe("");
  });

  it("describes the action, the issue and the file in the operand, and says to give exactly one action", () => {
    expect(pageHelp.operand).toMatch(/exactly one/);
    expect(pageHelp.operand).toMatch(/issue number/);
    expect(pageHelp.operand).toMatch(/JSON file/);
  });

  it("describes its one flag, --out, as render only", () => {
    expect(Object.keys(pageHelp.flags)).toEqual(["out"]);
    expect(pageHelp.flags["out"]).toMatch(/render only/);
  });

  it("gives one example for each action, each starting with harness decision page", () => {
    expect(pageHelp.examples.map((item) => item.command.split(" ")[3])).toEqual(
      ["check", "render", "publish"],
    );
    for (const example of pageHelp.examples) {
      expect(example.command.startsWith("harness decision page ")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exits 0, 1 and 2, each once, with a meaning", () => {
    expect(pageHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of pageHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says a usage error covers a missing --out on render", () => {
    expect(pageHelp.exits[2]?.meaning).toMatch(/render has no --out/);
  });

  it("says its effects are a mutation, and that check writes nothing", () => {
    expect(pageHelp.effects.kind).toBe("mutates");
    expect(pageHelp.effects.detail).toMatch(/check writes nothing/);
  });
});
