import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ArchiveError,
  archiveTools,
  parseCutoff,
  restoreArchive,
  type ArchiveReport,
  type Ledger,
  type RestoreReport,
} from "../ledger/index.js";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { fakes } from "./ledger-command-support.js";
import { contextWith } from "./command-support.js";
import {
  archiveCommands,
  type ArchiveFlag,
} from "./ledger-archive-commands.js";
import type { Opened } from "./ledger-commands.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  archiveTools: vi.fn(),
  restoreArchive: vi.fn(),
  parseCutoff: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({
  nodeArchiveFiles: {},
}));

const TIME_OF_DAY_MESSAGE =
  'Invalid cutoff "2026-11-26T00:00:00Z". Give a date such as 2026-11-26; events older than that day (UTC) are archived.';

const LEDGER = "/main/.kore/state/ledger.jsonl";
const ARCHIVE = "/main/.kore/state/ledger.archive-2026-11-26.jsonl.gz";
const NO_DATE =
  "No cutoff date given. Give a date such as 2026-11-26; events older than that day (UTC) are archived.\n";
const NO_LEDGER = "no ledger root is known; run the command from a checkout\n";

const ARCHIVED: ArchiveReport = {
  cutoff: "2026-11-26",
  dryRun: false,
  archive: ARCHIVE,
  moved: 2,
  movedBytes: 400,
  remaining: 5,
  ledgerBytesBefore: 1000,
  ledgerBytes: 600,
  archived: 2,
  archiveBytes: 120,
};

const RESTORED: RestoreReport = {
  dryRun: false,
  archive: ARCHIVE,
  restored: 2,
  ledgerBytesBefore: 600,
  ledgerBytes: 1000,
};

const OPENED: Opened = { ledger: { path: LEDGER } as Ledger };
const open = vi.fn<(context: CommandContext) => Promise<Opened>>();
const archiveOn = vi.fn<ArchiveFlag>();
const commands = archiveCommands(open, archiveOn);

async function run(
  name: "archive" | "restore",
  options: Record<string, string | boolean>,
  operand: string | undefined,
  json = false,
) {
  const deps = fakes();
  const context = contextWith(deps, options, json, operand);
  return { code: await commands[name]?.run(context), deps };
}

const REFUSAL =
  "A real archive run is refused: the ledger-archive flag is off. The owner turns it on with `harness flag activate ledger-archive --environment local`, once a verification outcome is recorded for the flag or the owner waives it; then rerun. A dry run (--dry-run) and harness ledger restore work with the flag off.\n";

beforeEach(() => {
  vi.resetAllMocks();
  archiveOn.mockResolvedValue(true);
  open.mockResolvedValue(OPENED);
  vi.mocked(parseCutoff).mockImplementation((text: string) =>
    text === "2026-11-26"
      ? { ok: true, date: text }
      : { ok: false, message: TIME_OF_DAY_MESSAGE },
  );
  vi.mocked(archiveTools).mockResolvedValue(ARCHIVED);
  vi.mocked(restoreArchive).mockResolvedValue(RESTORED);
});

describe("ledger archive refuses to run without a cutoff date", () => {
  it("names the date to give and archives nothing when no date is given", async () => {
    const { code, deps } = await run("archive", {}, undefined);
    expect(code).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(NO_DATE);
    expect(archiveTools).not.toHaveBeenCalled();
  });

  it("refuses a time of day, since the cutoff is always the start of a day", async () => {
    const { code, deps } = await run("archive", {}, "2026-11-26T00:00:00Z");
    expect(code).toBe(2);
    expect(parseCutoff).toHaveBeenCalledWith("2026-11-26T00:00:00Z");
    expect(deps.stderr).toHaveBeenCalledWith(`${TIME_OF_DAY_MESSAGE}\n`);
    expect(archiveTools).not.toHaveBeenCalled();
  });
});

describe("ledger archive and restore name the ledger they cannot open, and change nothing", () => {
  it("exits 1 with the ledger problem and archives nothing", async () => {
    open.mockResolvedValue({ error: NO_LEDGER.trimEnd() });
    const { code, deps } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(NO_LEDGER);
    expect(archiveTools).not.toHaveBeenCalled();
  });

  it("exits 1 with the ledger problem and restores nothing", async () => {
    open.mockResolvedValue({ error: NO_LEDGER.trimEnd() });
    const { code, deps } = await run("restore", {}, undefined);
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(NO_LEDGER);
    expect(restoreArchive).not.toHaveBeenCalled();
  });
});

describe("ledger archive reports what it did, or would do", () => {
  it("says what a dry run would move and that nothing was written", async () => {
    vi.mocked(archiveTools).mockResolvedValue({ ...ARCHIVED, dryRun: true });
    const { code, deps } = await run(
      "archive",
      { "dry-run": true },
      "2026-11-26",
    );
    expect(code).toBe(0);
    expect(archiveTools).toHaveBeenCalledWith(
      expect.objectContaining({ fs: deps.fs }),
      LEDGER,
      "2026-11-26",
      { dryRun: true },
    );
    expect(deps.stdout).toHaveBeenCalledWith(
      `dry run: would archive 2 tool event(s) older than 2026-11-26, 400 bytes, into ${ARCHIVE}; the ledger would go from 1000 to 600 bytes and the archive would be 120 bytes. Nothing was written.\n`,
    );
  });

  it("says what was archived and how to restore it", async () => {
    const { code, deps } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `archived 2 tool event(s) older than 2026-11-26, 400 bytes, into ${ARCHIVE}; the ledger went from 1000 to 600 bytes and the archive is 120 bytes. Restore them with: harness ledger restore\n`,
    );
  });

  it("prints the report as JSON under --json", async () => {
    const { deps } = await run("archive", {}, "2026-11-26", true);
    expect(deps.stdout).toHaveBeenCalledWith(`${JSON.stringify(ARCHIVED)}\n`);
  });

  it("exits 1 with the message when the archive cannot be made", async () => {
    vi.mocked(archiveTools).mockRejectedValue(
      new ArchiveError(
        "the archive would not give back the ledger's events in order; nothing was changed",
      ),
    );
    const { code, deps } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "the archive would not give back the ledger's events in order; nothing was changed\n",
    );
  });
});

describe("ledger restore reports what it did, or would do", () => {
  it("says what a dry run would put back and that nothing was written", async () => {
    vi.mocked(restoreArchive).mockResolvedValue({ ...RESTORED, dryRun: true });
    const { code, deps } = await run("restore", { "dry-run": true }, undefined);
    expect(code).toBe(0);
    expect(restoreArchive).toHaveBeenCalledWith(
      expect.objectContaining({ fs: deps.fs }),
      LEDGER,
      { dryRun: true },
    );
    expect(deps.stdout).toHaveBeenCalledWith(
      `dry run: would restore 2 archived event(s) from ${ARCHIVE} into the ledger, which would go from 600 to 1000 bytes. Nothing was written.\n`,
    );
  });

  it("says the archive is kept under a restored name", async () => {
    const { code, deps } = await run("restore", {}, undefined);
    expect(code).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `restored 2 archived event(s) from ${ARCHIVE} into the ledger, which is now 1000 bytes; the archive is kept beside it under a .restored-<time> name\n`,
    );
  });

  it("says there is nothing to restore when nothing is archived", async () => {
    vi.mocked(restoreArchive).mockResolvedValue({
      dryRun: false,
      archive: undefined,
      restored: 0,
      ledgerBytesBefore: 1000,
      ledgerBytes: 1000,
    });
    const { code, deps } = await run("restore", {}, undefined);
    expect(code).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      "nothing is archived, so there is nothing to restore.\n",
    );
  });
});

describe("ledger archive runs for real only with the ledger-archive flag on", () => {
  it("refuses a real run with the flag off, says how to turn it on, and archives nothing", async () => {
    archiveOn.mockResolvedValue(false);
    const { code, deps } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(REFUSAL);
    expect(archiveTools).not.toHaveBeenCalled();
  });

  it("runs a real run with the flag on", async () => {
    archiveOn.mockResolvedValue(true);
    const { code } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(0);
    expect(archiveTools).toHaveBeenCalledWith(
      expect.anything(),
      LEDGER,
      "2026-11-26",
      { dryRun: false },
    );
  });

  it("runs a dry run with the flag off, and does not ask for the flag", async () => {
    archiveOn.mockResolvedValue(false);
    const { code } = await run("archive", { "dry-run": true }, "2026-11-26");
    expect(code).toBe(0);
    expect(archiveTools).toHaveBeenCalledWith(
      expect.anything(),
      LEDGER,
      "2026-11-26",
      { dryRun: true },
    );
    expect(archiveOn).not.toHaveBeenCalled();
  });

  it("restores with the flag off, and does not ask for the flag", async () => {
    archiveOn.mockResolvedValue(false);
    const { code } = await run("restore", {}, undefined);
    expect(code).toBe(0);
    expect(restoreArchive).toHaveBeenCalled();
    expect(archiveOn).not.toHaveBeenCalled();
  });

  it("refuses a real run, with the reason, when the flag cannot be read", async () => {
    archiveOn.mockRejectedValue(
      new FlagError(
        "infra/environments/local/environment.yaml is not a JSON object; environment overlays stay JSON-compatible YAML. Fix the syntax, then rerun.",
      ),
    );
    const { code, deps } = await run("archive", {}, "2026-11-26");
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "infra/environments/local/environment.yaml is not a JSON object; environment overlays stay JSON-compatible YAML. Fix the syntax, then rerun.\n",
    );
    expect(archiveTools).not.toHaveBeenCalled();
  });
});
