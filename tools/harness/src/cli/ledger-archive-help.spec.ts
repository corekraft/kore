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

  it("says a failure once the commit has started, before or after the ledger is replaced, leaves the commit marker, and names the command that finishes the run", () => {
    const failed = archiveHelp.exits.find((exit) => exit.code === 1);
    expect(failed?.meaning).toContain(
      "the ledger is left as it was only if the failure came before the commit started",
    );
    expect(failed?.meaning).toContain("ledger.jsonl.committing");
    expect(failed?.meaning).toContain("harness ledger archive <cutoff>");
    expect(failed?.meaning).toContain("harness ledger restore");
  });

  it("says a restore needs every checkout built from this change, and no other ledger writer running during it", () => {
    expect(restoreHelp.effects.detail).toContain(
      "no other ledger writer may run during the restore",
    );
    expect(restoreHelp.effects.detail).toContain(
      "a writer built before it takes no append lock",
    );
  });

  it("says a failure once the commit has started, before or after the ledger is replaced, leaves the commit marker, and names the command that finishes the run, on restore", () => {
    const failed = restoreHelp.exits.find((exit) => exit.code === 1);
    expect(failed?.meaning).toContain(
      "the ledger is left as it was only if the failure came before the commit started",
    );
    expect(failed?.meaning).toContain("ledger.jsonl.committing");
    expect(failed?.meaning).toContain("harness ledger restore");
  });
});
