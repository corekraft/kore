import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFileSystem } from "../testing/index.js";
import {
  copyStageLedger,
  type LedgerCopy,
  type OverlayView,
} from "./stage-ledger-copy.js";

const ROOT = "/repo";
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LEDGER_TEXT =
  '{"kind":"platform.rolled-out"}\n{"kind":"orchestrate.tick-plan"}\n';
const TARGET_TEXT = JSON.stringify({
  features: { "database-backups": true },
  backup: { target: { kind: "interim" } },
});
const NO_TARGET_TEXT = JSON.stringify({
  features: { "database-backups": true },
});

function overlay(features: Record<string, boolean>, text: string): OverlayView {
  return { environment: "vps", text, features };
}

let copy: { copy: LedgerCopy["copy"] };

beforeEach(() => {
  vi.resetAllMocks();
  copy = { copy: vi.fn(() => Promise.resolve()) };
});

describe("copyStageLedger skips with a named message while database-backups is off", () => {
  it("names the flag and the environment, and reads neither the ledger nor the copy", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);
    const readFile = vi.spyOn(fs, "readFile");

    expect(
      await copyStageLedger(
        overlay({ "database-backups": false }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
      ),
    ).toEqual({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("treats a flag the overlay does not declare as off", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(
      await copyStageLedger(overlay({}, TARGET_TEXT), fs, ROOT, copy),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger skips with a named message while the backup target is missing", () => {
  it("names the target and the environment, and copies nothing", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(
      await copyStageLedger(
        overlay({ "database-backups": true }, NO_TARGET_TEXT),
        fs,
        ROOT,
        copy,
      ),
    ).toEqual({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("counts a backup block that declares no target as missing", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(
      await copyStageLedger(
        overlay(
          { "database-backups": true },
          JSON.stringify({ features: {}, backup: {} }),
        ),
        fs,
        ROOT,
        copy,
      ),
    ).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger hands the stage ledger, and nothing else, to the copy", () => {
  it("passes the ledger text once, when the flag is on and a target is declared", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);
    fs.files.set("/repo/infra/secrets/agents-logins.env", "AGENT_TOKEN=x\n");

    expect(
      await copyStageLedger(
        overlay({ "database-backups": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
      ),
    ).toEqual({ status: "copied" });
    expect(copy.copy).toHaveBeenCalledTimes(1);
    expect(copy.copy).toHaveBeenCalledWith(LEDGER_TEXT);
  });

  it("refuses a missing ledger with a message that says what to do, and copies nothing", async () => {
    const fs = new MemoryFileSystem();

    await expect(
      copyStageLedger(
        overlay({ "database-backups": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
      ),
    ).rejects.toThrow(`no stage ledger at ${LEDGER}`);
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("rethrows a ledger read failure that is not a missing file", async () => {
    const fs = new MemoryFileSystem();
    vi.spyOn(fs, "readFile").mockRejectedValue(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );

    await expect(
      copyStageLedger(
        overlay({ "database-backups": true }, TARGET_TEXT),
        fs,
        ROOT,
        copy,
      ),
    ).rejects.toThrow("EACCES: permission denied");
    expect(copy.copy).not.toHaveBeenCalled();
  });
});
