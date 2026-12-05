import { describe, expect, it } from "vitest";
import { ledgerCommands } from "./ledger-commands.js";
import { ledgerCopyCommand } from "./ledger-copy-commands.js";
import { ledgerDomain } from "./ledger-domain.js";

describe("the ledger domain offers the copy beside its existing commands", () => {
  it("adds copy and keeps every command the ledger already had", () => {
    expect(ledgerDomain["copy"]).toBe(ledgerCopyCommand);
    for (const [name, command] of Object.entries(ledgerCommands)) {
      expect(ledgerDomain[name]).toBe(command);
    }
  });
});
