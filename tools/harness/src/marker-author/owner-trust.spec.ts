import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseHarnessConfig } from "../flow/index.js";
import type { FileSystem } from "../runtime/index.js";
import { ownerTrustOf } from "./owner-trust.js";

vi.mock("../flow/index.js", () => ({
  HARNESS_CONFIG: ".claude/harness.json",
  parseHarnessConfig: vi.fn(),
}));

const ROOT = "/repo";
const CONFIG = "/repo/.claude/harness.json";
const TEXT = '{"ownerLogin":"junners"}';

function fsOf(present: boolean) {
  return {
    exists: vi.fn(async () => present),
    readFile: vi.fn(async () => TEXT),
  };
}

const asFs = (fs: ReturnType<typeof fsOf>) => fs as unknown as FileSystem;
const parsed = (value: object) =>
  value as ReturnType<typeof parseHarnessConfig>;

beforeEach(() => {
  vi.mocked(parseHarnessConfig).mockReturnValue(
    parsed({ ownerLogin: "junners" }),
  );
});

describe("ownerTrustOf", () => {
  it("trusts nothing and reads no file while the flag is off", async () => {
    const fs = fsOf(true);
    await expect(ownerTrustOf(asFs(fs), ROOT, false)).resolves.toEqual({
      value: undefined,
    });
    expect(fs.exists).not.toHaveBeenCalled();
  });

  it("trusts the owner the parsed config names, reading the config file, while the flag is on", async () => {
    const fs = fsOf(true);
    await expect(ownerTrustOf(asFs(fs), ROOT, true)).resolves.toEqual({
      value: { owner: "junners" },
    });
    expect(fs.readFile).toHaveBeenCalledWith(CONFIG);
    expect(parseHarnessConfig).toHaveBeenCalledWith(
      TEXT,
      ".claude/harness.json",
    );
  });

  it("refuses, and names the flag and the config file, when the config file is missing", async () => {
    const result = await ownerTrustOf(asFs(fsOf(false)), ROOT, true);
    expect(result).toEqual({
      error: expect.stringContaining("marker-known-authors"),
    });
    expect(result).toEqual({
      error: expect.stringContaining(".claude/harness.json"),
    });
  });

  it("refuses, and says to set ownerLogin, when the parsed config names no owner", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(parsed({}));
    const result = await ownerTrustOf(asFs(fsOf(true)), ROOT, true);
    expect(result).toEqual({
      error: expect.stringContaining("Set ownerLogin there"),
    });
  });

  it("refuses, and names ownerLogin, when the parsed config names an empty owner", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(parsed({ ownerLogin: "" }));
    const result = await ownerTrustOf(asFs(fsOf(true)), ROOT, true);
    expect(result).toEqual({ error: expect.stringContaining("ownerLogin") });
    expect(result).not.toHaveProperty("value");
  });

  it("returns the parse error, and no trust, when the config is not valid", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(
      parsed({ error: "bad config" }),
    );
    expect(await ownerTrustOf(asFs(fsOf(true)), ROOT, true)).toEqual({
      error: "bad config",
    });
  });
});
