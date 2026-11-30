import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  decisionInboxRecheckOn,
  INBOX_RECHECK_FLAG,
} from "./inbox-recheck-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const FS = {} as FileSystem;
const ROOT = "/repo";

beforeEach(() => {
  vi.mocked(environments).mockReset();
  vi.mocked(readOverlay).mockReset();
});

describe("INBOX_RECHECK_FLAG names the decision-inbox-recheck flag", () => {
  it("is the flag the local overlay declares for the inbox re-check", () => {
    expect(INBOX_RECHECK_FLAG).toBe("decision-inbox-recheck");
  });
});

describe("decisionInboxRecheckOn reads the flag from the local overlay", () => {
  it("is on only when the local overlay sets the flag to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      features: { [INBOX_RECHECK_FLAG]: true },
    } as never);

    await expect(decisionInboxRecheckOn(FS, ROOT)).resolves.toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, "local");
  });

  it("is off when the local overlay sets the flag to false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      features: { [INBOX_RECHECK_FLAG]: false },
    } as never);

    await expect(decisionInboxRecheckOn(FS, ROOT)).resolves.toBe(false);
  });

  it("is off when the local overlay does not name the flag", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({ features: {} } as never);

    await expect(decisionInboxRecheckOn(FS, ROOT)).resolves.toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["staging"]);

    await expect(decisionInboxRecheckOn(FS, ROOT)).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("passes a malformed overlay's refusal through unchanged", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new Error("local overlay is malformed"),
    );

    await expect(decisionInboxRecheckOn(FS, ROOT)).rejects.toThrow(
      "local overlay is malformed",
    );
  });
});
