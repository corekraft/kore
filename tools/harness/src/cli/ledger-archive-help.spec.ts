import { describe, expect, it } from "vitest";
import type { CommandHelp } from "../runtime/index.js";
import { archiveHelp, restoreHelp } from "./ledger-archive-help.js";

const records: [string, CommandHelp][] = [
  ["archive", archiveHelp],
  ["restore", restoreHelp],
];

describe("the archive and restore help records", () => {
  it.each(records)(
    "%s states its purpose, when and whenNot as text",
    (_name, record) => {
      expect(record.purpose.trim()).not.toBe("");
      expect(record.when.trim()).not.toBe("");
      expect(record.whenNot.trim()).not.toBe("");
    },
  );

  it.each(records)(
    "%s gives examples that start with harness ledger and say what they show",
    (_name, record) => {
      expect(record.examples.length).toBeGreaterThan(0);
      for (const example of record.examples) {
        expect(example.command.startsWith("harness ledger ")).toBe(true);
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

  it("says the cutoff is required and has no default, on archive", () => {
    expect(archiveHelp.operand).toMatch(/Required: there is no default cutoff/);
  });

  it("says how an archived event is restored, on archive", () => {
    expect(archiveHelp.seeAlso).toContain("ledger restore");
  });
});
