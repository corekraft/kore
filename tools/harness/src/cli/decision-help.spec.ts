import { describe, expect, it } from "vitest";
import type { CommandHelp } from "../runtime/index.js";
import * as help from "./decision-help.js";

const records: [string, CommandHelp][] = [["ask", help.askHelp]];

describe("the decision help records", () => {
  it.each(records)(
    "%s states its purpose, when and whenNot as text",
    (_name, record) => {
      expect(record.purpose.trim()).not.toBe("");
      expect(record.when.trim()).not.toBe("");
      expect(record.whenNot.trim()).not.toBe("");
    },
  );

  it.each(records)(
    "%s gives examples that start with harness and say what they show",
    (_name, record) => {
      expect(record.examples.length).toBeGreaterThan(0);
      for (const example of record.examples) {
        expect(example.command.startsWith("harness decision ")).toBe(true);
        expect(example.shows.trim()).not.toBe("");
      }
    },
  );

  it.each(records)("%s describes every flag in one line", (_name, record) => {
    for (const text of Object.values(record.flags)) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/[\r\n]/);
    }
  });

  it.each(records)(
    "%s lists exit 0 and no exit code twice, each with a meaning",
    (_name, record) => {
      const codes = record.exits.map((exit) => exit.code);
      expect(codes).toContain(0);
      expect(new Set(codes).size).toBe(codes.length);
      for (const exit of record.exits) {
        expect(exit.meaning.trim()).not.toBe("");
      }
    },
  );

  it.each(records)(
    "%s says it mutates the ledger, and that the ledger is append-only",
    (_name, record) => {
      expect(record.effects.kind).toBe("mutates");
      expect(record.effects.detail).toContain("append-only");
    },
  );

  it.each(records)(
    "%s says the decision-advisor flag refuses it while the flag is off",
    (_name, record) => {
      expect(record.purpose).toContain("decision-advisor flag is off");
    },
  );

  it("describes exactly the flags each command declares", () => {
    expect(Object.keys(help.askHelp.flags).sort()).toEqual([
      "action",
      "action-file",
      "category",
      "idea",
      "issue",
      "ledger",
      "question",
      "question-file",
    ]);
  });
});

describe("the ask record takes --idea or --issue, one of them", () => {
  it("says the usage exit is for neither flag, and names --issue beside --idea", () => {
    const usage = help.askHelp.exits.find((exit) => exit.code === 2);
    expect(usage?.meaning).toContain("neither --idea nor --issue");
  });

  it("says --issue is a plain ticket's issue number, given in place of --idea", () => {
    expect(help.askHelp.flags["issue"]).toContain("plain ticket");
  });
});

describe("the ask record's outside-product text", () => {
  it("says the outside-product check refuses a brief with no counted verdict, and that it is off by default", () => {
    expect(help.askHelp.purpose).toContain(
      "While decision-ask-outside-product is also on in the local overlay (off by default), a brief issue with no counted outside-product verdict is refused the same way, naming decision post verdict --outside-product;",
    );
  });

  it("says the question quotes each counter-argument under its verdict heading, with its text quoted line by line", () => {
    expect(help.askHelp.purpose).toContain(
      "a brief with one is asked with its counter-arguments quoted under the question: the outside-product verdict's first, then the in-product verdict's when it differs. Each quote opens with `Strongest counter-argument from the <outside-product|in-product> verdict (challenger session <session>, <verdict comment URL>):` and gives its text line by line, each line after `> `, a blank line as a bare `>`.",
    );
  });

  it("names the outside-product refusal under exit 1, with nothing posted", () => {
    const refusal = help.askHelp.exits.find((exit) => exit.code === 1);
    expect(refusal?.meaning).toContain(
      "a brief has no counted outside-product verdict while decision-ask-outside-product is on",
    );
  });
});

describe("the ask record's research-first text", () => {
  it("says the research check refuses a brief no researcher wrote or whose reversibility lacks a line, and that it is off by default", () => {
    expect(help.askHelp.purpose).toContain(
      "While decision-research-first is also on in the local overlay (off by default), a brief issue that no researcher wrote, or whose reversibility section lacks one of its five lines (flag, split, staged, alternative, first step), is refused the same way, sending it back to the researcher and naming what is missing;",
    );
  });

  it("says a researched brief's question quotes its five tried lines under What was tried, each line after `> `", () => {
    expect(help.askHelp.purpose).toContain(
      "a brief with them is asked with the five lines quoted under `What was tried to make it reversible (researcher session <session>):`, each line after `> `, above any counter-argument.",
    );
  });

  it("names the research refusal under exit 1, with nothing posted", () => {
    const refusal = help.askHelp.exits.find((exit) => exit.code === 1);
    expect(refusal?.meaning).toContain(
      "a brief no researcher wrote or whose reversibility lacks a line while decision-research-first is on",
    );
  });
});

describe("the ask record under decision-charter-matcher", () => {
  it("says which questions are the owner's with the flag off and with it on", () => {
    expect(help.askHelp.when).toContain(
      "With decision-charter-matcher off in the local overlay, reserved means the ADR 0120 reserved list; with it on, a hard limit of ADR 0215 or a secret path.",
    );
  });
});
