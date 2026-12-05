import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOverlay } from "../flag/index.js";
import { MemoryArchiveFiles, MemoryFileSystem } from "../testing/index.js";
import { archiveName, encodeEntry } from "./archive-format.js";
import { copyStageLedger, type LedgerCopy } from "./stage-ledger-copy.js";

vi.mock("../flag/index.js", () => ({
  readOverlay: vi.fn(),
}));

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

function overlay(features: Record<string, boolean>, text: string) {
  return {
    environment: "vps",
    path: "infra/environments/vps/environment.yaml",
    text,
    features,
  };
}

let copy: { copy: LedgerCopy["copy"] };

beforeEach(() => {
  vi.resetAllMocks();
  copy = { copy: vi.fn(() => Promise.resolve()) };
});

describe("copyStageLedger skips with a named message while database-backups is off", () => {
  it("names the flag and the environment, and reads neither the ledger nor the copy", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": false }, TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);
    const readFile = vi.spyOn(fs, "readFile");

    expect(await copyStageLedger(fs, ROOT, "vps", copy)).toEqual({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("treats a flag the overlay does not declare as off", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay({}, TARGET_TEXT));
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(await copyStageLedger(fs, ROOT, "vps", copy)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger skips with a named message while the backup target is missing", () => {
  it("names the target and the environment, and copies nothing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, NO_TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(await copyStageLedger(fs, ROOT, "vps", copy)).toEqual({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("counts a backup block that declares no target as missing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay(
        { "database-backups": true },
        JSON.stringify({ features: {}, backup: {} }),
      ),
    );
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);

    expect(await copyStageLedger(fs, ROOT, "vps", copy)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger copies the whole history, archived events included", () => {
  it("hands the copy the archived events back in their places", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, '{"kind":"platform.rolled-out"}\n');
    const files = new MemoryArchiveFiles(fs.files);
    fs.files.set(
      archiveName(LEDGER, "2026-11-26"),
      `${encodeEntry({ g: 0, kind: "tool.start", occurredAt: "2026-11-02T00:00:00.000Z", line: '{"kind":"tool.start"}' })}\n`,
    );

    expect(await copyStageLedger(fs, ROOT, "vps", copy, files)).toEqual({
      status: "copied",
    });
    expect(copy.copy).toHaveBeenCalledWith(
      '{"kind":"tool.start"}\n{"kind":"platform.rolled-out"}\n',
    );
  });
});

describe("copyStageLedger hands the stage ledger, and nothing else, to the copy", () => {
  it("passes the ledger text once, when the flag is on and a target is declared", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();
    fs.files.set(LEDGER, LEDGER_TEXT);
    fs.files.set("/repo/infra/secrets/agents-logins.env", "AGENT_TOKEN=x\n");

    expect(await copyStageLedger(fs, ROOT, "vps", copy)).toEqual({
      status: "copied",
    });
    expect(copy.copy).toHaveBeenCalledTimes(1);
    expect(copy.copy).toHaveBeenCalledWith(LEDGER_TEXT);
  });

  it("refuses a missing ledger with a message that says what to do, and copies nothing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();

    await expect(copyStageLedger(fs, ROOT, "vps", copy)).rejects.toThrow(
      `no stage ledger at ${LEDGER}`,
    );
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("rethrows a ledger read failure that is not a missing file", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    const fs = new MemoryFileSystem();
    vi.spyOn(fs, "readFile").mockRejectedValue(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );

    await expect(copyStageLedger(fs, ROOT, "vps", copy)).rejects.toThrow(
      "EACCES: permission denied",
    );
    expect(copy.copy).not.toHaveBeenCalled();
  });
});
