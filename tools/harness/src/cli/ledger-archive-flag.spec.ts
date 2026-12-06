import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { root } from "./flag-command-helpers.js";
import {
  LEDGER_ARCHIVE_FLAG,
  archiveFlagOn,
  ledgerArchiveOn,
} from "./ledger-archive-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("./flag-command-helpers.js", () => ({ root: vi.fn() }));

const fs = {} as FileSystem;

const overlay = (features: Record<string, boolean>): Overlay => ({
  environment: "local",
  path: "infra/environments/local/environment.yaml",
  text: "",
  features,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ledgerArchiveOn", () => {
  it("names the ledger-archive flag", () => {
    expect(LEDGER_ARCHIVE_FLAG).toBe("ledger-archive");
  });

  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await ledgerArchiveOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the local overlay says about ledger-archive when it sets it to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue(
        overlay({ [LEDGER_ARCHIVE_FLAG]: set }),
      );

      expect(await ledgerArchiveOn(fs, "/repo")).toBe(expected);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
    },
  );

  it("is off when the local overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    expect(await ledgerArchiveOn(fs, "/repo")).toBe(false);
  });
});

describe("archiveFlagOn", () => {
  it("reads the local overlay of the checkout the command runs in", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ [LEDGER_ARCHIVE_FLAG]: true }),
    );
    vi.mocked(root).mockResolvedValue("/repo");
    const { context, deps } = fakeContext();

    expect(await archiveFlagOn(context)).toBe(true);
    expect(root).toHaveBeenCalledWith(context);
    expect(readOverlay).toHaveBeenCalledWith(deps.fs, "/repo", "local");
  });
});
