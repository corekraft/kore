import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  fromResultOn,
  FROM_RESULT_FLAG,
  requireFromResultFlag,
} from "./pr-from-result-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const ROOT = "/repo";
const fs = {} as FileSystem;

const overlayWith = (features: Record<string, boolean>): Overlay =>
  ({ name: "local", features }) as unknown as Overlay;

describe("the pr-from-result flag", () => {
  it("is named pr-from-result", () => {
    expect(FROM_RESULT_FLAG).toBe("pr-from-result");
  });

  it("is off when no environment has an overlay", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await fromResultOn(fs, ROOT)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("is off when the local overlay does not set it", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));

    expect(await fromResultOn(fs, ROOT)).toBe(false);
  });

  it("is off when the local overlay sets it to false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [FROM_RESULT_FLAG]: false }),
    );

    expect(await fromResultOn(fs, ROOT)).toBe(false);
  });

  it("refuses to run, in one sentence that names the flag, while the flag is off", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));

    await expect(requireFromResultFlag(fs, ROOT)).rejects.toThrow(
      "The flag pr-from-result is off, so nothing was read or changed; run harness flag progress to see the flags.",
    );
  });

  it("is on only when the local overlay sets it to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [FROM_RESULT_FLAG]: true }),
    );

    expect(await fromResultOn(fs, ROOT)).toBe(true);
  });
});
