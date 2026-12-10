import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command, CommandHelp } from "../runtime/index.js";
import { pollReadCacheCommand } from "./github-read-cache-command.js";

const {
  ledgerCommands,
  openLedger,
  archiveCommands,
  archiveRecord,
  archiveFlagOn,
  copyCommand,
} = vi.hoisted(() => {
  const HELP: CommandHelp = {
    purpose: "A stub command.",
    when: "In a test.",
    whenNot: "Outside a test.",
    flags: {},
    examples: [{ command: "harness stub", shows: "nothing" }],
    exits: [{ code: 0, meaning: "always" }],
    effects: { kind: "read-only", detail: "nothing" },
    seeAlso: [],
  };
  const command: Command = {
    help: HELP,
    summary: "x",
    run: () => Promise.resolve(0),
  };
  return {
    ledgerCommands: { record: command, list: command },
    openLedger: () => Promise.resolve({ error: "stub" }),
    archiveCommands: vi.fn(),
    archiveRecord: { archive: command, restore: command },
    archiveFlagOn: () => Promise.resolve(false),
    copyCommand: command,
  };
});

vi.mock("./ledger-commands.js", () => ({ ledgerCommands, openLedger }));
vi.mock("./ledger-archive-commands.js", () => ({ archiveCommands }));
vi.mock("./ledger-archive-flag.js", () => ({ archiveFlagOn }));
vi.mock("./github-read-cache-command.js", () => ({ pollReadCacheCommand: {} }));
vi.mock("./ledger-copy-commands.js", () => ({
  ledgerCopyCommand: copyCommand,
}));

async function loadDomain() {
  vi.resetModules();
  return import("./ledger-domain.js");
}

describe("ledgerDomain command map", () => {
  beforeEach(() => {
    archiveCommands.mockReturnValue(archiveRecord);
  });

  it("keeps every ledger command under its own name", async () => {
    const { ledgerDomain } = await loadDomain();
    expect(ledgerDomain.record).toBe(ledgerCommands.record);
    expect(ledgerDomain.list).toBe(ledgerCommands.list);
    expect(ledgerDomain["poll-read-cache"]).toBe(pollReadCacheCommand);
  });

  it("adds the archive and restore commands the archive commands module builds", async () => {
    const { ledgerDomain } = await loadDomain();
    expect(ledgerDomain.archive).toBe(archiveRecord.archive);
    expect(ledgerDomain.restore).toBe(archiveRecord.restore);
  });

  it("builds the archive commands on the ledger's own openLedger and the ledger-archive flag reader", async () => {
    await loadDomain();
    expect(archiveCommands).toHaveBeenCalledWith(openLedger, archiveFlagOn);
  });

  it("adds the copy command beside the ledger's commands, keeping each one under its own name", async () => {
    const { ledgerDomain } = await loadDomain();
    expect(ledgerDomain.copy).toBe(copyCommand);
  });

  it("exposes only the ledger, archive, read-cache poll and copy commands, dropping none of them", async () => {
    const { ledgerDomain } = await loadDomain();
    expect(Object.keys(ledgerDomain).sort()).toEqual([
      "archive",
      "copy",
      "list",
      "poll-read-cache",
      "record",
      "restore",
    ]);
  });
});
