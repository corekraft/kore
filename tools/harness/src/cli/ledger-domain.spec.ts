import { describe, expect, it, vi } from "vitest";
import { ledgerDomain } from "./ledger-domain.js";

const { ledgerCommands, copyCommand } = vi.hoisted(() => ({
  ledgerCommands: {
    record: { marker: "record" },
    list: { marker: "list" },
  },
  copyCommand: { marker: "copy" },
}));

vi.mock("./ledger-commands.js", () => ({ ledgerCommands }));
vi.mock("./ledger-copy-commands.js", () => ({
  ledgerCopyCommand: copyCommand,
}));

describe("the ledger domain offers the copy beside the ledger's own commands", () => {
  it("adds copy and keeps every command the ledger already had, unchanged", () => {
    expect(ledgerDomain).toEqual({
      record: ledgerCommands.record,
      list: ledgerCommands.list,
      copy: copyCommand,
    });
    expect(ledgerDomain["copy"]).toBe(copyCommand);
  });
});
