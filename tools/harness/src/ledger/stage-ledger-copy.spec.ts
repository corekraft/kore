import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOverlay } from "../flag/index.js";
import type { ArchiveFiles } from "../runtime/index.js";
import { historyText } from "./ledger-archive.js";
import { fakeFileSystem, withCode } from "./ledger-support.js";
import { copyStageLedger, type LedgerCopy } from "./stage-ledger-copy.js";

vi.mock("../flag/index.js", () => ({
  readOverlay: vi.fn(),
}));
vi.mock("./ledger-archive.js", () => ({
  historyText: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({
  nodeArchiveFiles: {},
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
const FILES = {} as ArchiveFiles;

function overlay(features: Record<string, boolean>, text: string) {
  return {
    environment: "vps",
    path: "infra/environments/vps/environment.yaml",
    text,
    features,
  };
}

let copy: { copy: LedgerCopy["copy"] };
let fs: ReturnType<typeof fakeFileSystem>;

beforeEach(() => {
  vi.resetAllMocks();
  copy = { copy: vi.fn(() => Promise.resolve()) };
  fs = fakeFileSystem();
});

describe("copyStageLedger skips with a named message while database-backups is off", () => {
  it("names the flag and the environment, and reads neither the ledger nor the copy", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": false }, TARGET_TEXT),
    );

    expect(await copyStageLedger(fs, ROOT, "vps", copy, FILES)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("treats a flag the overlay does not declare as off", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay({}, TARGET_TEXT));

    expect(await copyStageLedger(fs, ROOT, "vps", copy, FILES)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("database-backups is off in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger skips with a named message while the backup target is missing", () => {
  it("names the target and the environment, and copies nothing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, NO_TARGET_TEXT),
    );

    expect(await copyStageLedger(fs, ROOT, "vps", copy, FILES)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("counts a backup block that declares no target as missing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay(
        { "database-backups": true },
        JSON.stringify({ features: {}, backup: {} }),
      ),
    );

    expect(await copyStageLedger(fs, ROOT, "vps", copy, FILES)).toMatchObject({
      status: "skipped",
      message: expect.stringContaining("backup.target is not declared in vps"),
    });
    expect(historyText).not.toHaveBeenCalled();
    expect(copy.copy).not.toHaveBeenCalled();
  });
});

describe("copyStageLedger hands the stage ledger, and nothing else, to the copy", () => {
  it("passes the history text once, read for the ledger path, when the flag is on and a target is declared", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    vi.mocked(historyText).mockResolvedValue(LEDGER_TEXT);

    expect(await copyStageLedger(fs, ROOT, "vps", copy, FILES)).toEqual({
      status: "copied",
    });
    expect(historyText).toHaveBeenCalledWith(fs, FILES, LEDGER);
    expect(copy.copy).toHaveBeenCalledTimes(1);
    expect(copy.copy).toHaveBeenCalledWith(LEDGER_TEXT);
  });

  it("refuses a missing ledger with a message that says what to do, and copies nothing", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    vi.mocked(historyText).mockRejectedValue(withCode("ENOENT"));

    await expect(copyStageLedger(fs, ROOT, "vps", copy, FILES)).rejects.toThrow(
      `no stage ledger at ${LEDGER}`,
    );
    expect(copy.copy).not.toHaveBeenCalled();
  });

  it("rethrows a ledger read failure that is not a missing file", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "database-backups": true }, TARGET_TEXT),
    );
    vi.mocked(historyText).mockRejectedValue(
      withCode("EACCES", "EACCES: permission denied"),
    );

    await expect(copyStageLedger(fs, ROOT, "vps", copy, FILES)).rejects.toThrow(
      "EACCES: permission denied",
    );
    expect(copy.copy).not.toHaveBeenCalled();
  });
});
