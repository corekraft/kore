import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchiveFiles } from "../runtime/index.js";
import { historyText } from "./ledger-archive.js";
import { fakeFileSystem, withCode } from "./ledger-support.js";
import {
  copyStageLedger,
  type LedgerCopy,
  type OverlayView,
} from "./stage-ledger-copy.js";

vi.mock("./ledger-archive.js", () => ({
  historyText: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  nodeArchiveFiles: {},
}));

const ROOT = "/repo";
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LEDGER_TEXT =
  '{"kind":"platform.rolled-out"}\n{"kind":"orchestrate.tick-plan"}\n';
const TARGET_TEXT = JSON.stringify({
  features: { "ledger-offsite-copy": true },
  backup: { target: { kind: "interim" } },
});
const NO_TARGET_TEXT = JSON.stringify({
  features: { "ledger-offsite-copy": true },
});
const FILES = {} as ArchiveFiles;

function overlay(features: Record<string, boolean>, text: string): OverlayView {
  return { environment: "vps", text, features };
}

let copy: { copy: LedgerCopy["copy"] };
let fs: ReturnType<typeof fakeFileSystem>;

beforeEach(() => {
  vi.resetAllMocks();
  copy = { copy: vi.fn(() => Promise.resolve({ status: "copied" as const })) };
  fs = fakeFileSystem();
});

describe("copyStageLedger skips with a named message while ledger-offsite-copy is off", () => {
  it("names the flag and the environment, and reads neither the ledger nor the copy", async () => {
    expect(
      await copyStageLedger(
        overlay({ "ledger-offsite-copy": false }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("ledger-offsite-copy is off in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("treats a flag the overlay does not declare as off", async () => {
    expect(
      await copyStageLedger(overlay({}, TARGET_TEXT), fs, ROOT, copy, FILES),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("ledger-offsite-copy is off in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("does not copy on database-backups alone, since the ledger is not a database", async () => {
    expect(
      await copyStageLedger(
        overlay(
          { "database-backups": true, "ledger-offsite-copy": false },
          TARGET_TEXT,
        ),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("ledger-offsite-copy is off in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger skips with a named message while the backup target is missing", () => {
  it("names the target and the environment, and copies nothing", async () => {
    expect(
      await copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, NO_TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("counts a backup block that declares no target as missing", async () => {
    expect(
      await copyStageLedger(
        overlay(
          { "ledger-offsite-copy": true },
          JSON.stringify({ features: {}, backup: {} }),
        ),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger hands the stage ledger, and nothing else, to the copy", () => {
  it("passes the history text once, read for the ledger path, when the flag is on and a target is declared", async () => {
    vi.mocked(historyText).mockResolvedValue(LEDGER_TEXT);

    expect(
      await copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toEqual({ status: "copied" });
    expect(historyText).toHaveBeenCalledWith(fs, FILES, LEDGER);
    expect(copy.copy).toHaveBeenCalledTimes(1);
    expect(copy.copy).toHaveBeenCalledWith(LEDGER_TEXT);
  });

  it("refuses a missing ledger with a message that says what to do, and copies nothing", async () => {
    vi.mocked(historyText).mockRejectedValue(withCode("ENOENT"));

    await expect(
      copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).rejects.toThrow(`no stage ledger at ${LEDGER}`);
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("rethrows a ledger read failure that is not a missing file", async () => {
    vi.mocked(historyText).mockRejectedValue(
      withCode("EACCES", "EACCES: permission denied"),
    );

    await expect(
      copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).rejects.toThrow("EACCES: permission denied");
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger returns the outcome the copy reports, so a named skip from kore is not reported as copied", () => {
  it("returns the skip the copy reports, as the outcome", async () => {
    vi.mocked(historyText).mockResolvedValue(LEDGER_TEXT);
    const skip = {
      status: "skipped" as const,
      message:
        "no credential document at /repo/infra/environments/vps/secrets/backup-write.enc.yaml",
    };
    copy.copy = vi.fn(() => Promise.resolve(skip));

    expect(
      await copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toEqual(skip);
  });

  it("returns the freshness warning the copy reports with the copied outcome", async () => {
    vi.mocked(historyText).mockResolvedValue(LEDGER_TEXT);
    copy.copy = vi.fn(() =>
      Promise.resolve({ status: "copied" as const, warning: "a late copy" }),
    );

    expect(
      await copyStageLedger(
        overlay({ "ledger-offsite-copy": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
        FILES,
      ),
    ).toEqual({ status: "copied", warning: "a late copy" });
  });
});
