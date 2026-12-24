import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { ownerTrustOf } from "./owner-trust.js";

const ROOT = "/repo";
const CONFIG = "/repo/.claude/harness.json";

function fsWith(files: Record<string, string>): FileSystem {
  const fs = {
    exists: async (path: string) => path in files,
    readFile: async (path: string) => files[path] ?? "",
  };
  return fs as unknown as FileSystem;
}

describe("ownerTrustOf", () => {
  it("trusts nothing and reads no file while the flag is off", async () => {
    const fs = fsWith({});
    await expect(ownerTrustOf(fs, ROOT, false)).resolves.toEqual({
      value: undefined,
    });
  });

  it("trusts the configured owner login while the flag is on", async () => {
    const fs = fsWith({ [CONFIG]: JSON.stringify({ ownerLogin: "junners" }) });
    await expect(ownerTrustOf(fs, ROOT, true)).resolves.toEqual({
      value: { owner: "junners" },
    });
  });

  it("refuses, and names the flag and the config file, when the config file is missing", async () => {
    const result = await ownerTrustOf(fsWith({}), ROOT, true);
    expect(result).toHaveProperty("error");
    expect(result).toEqual({
      error: expect.stringContaining("marker-known-authors"),
    });
    expect(result).toEqual({
      error: expect.stringContaining(".claude/harness.json"),
    });
  });

  it("refuses, and says to set ownerLogin, when the config names no owner", async () => {
    const fs = fsWith({ [CONFIG]: JSON.stringify({}) });
    const result = await ownerTrustOf(fs, ROOT, true);
    expect(result).toEqual({
      error: expect.stringContaining("Set ownerLogin there"),
    });
  });

  it("returns the parse error, and no trust, when the config is not valid", async () => {
    const fs = fsWith({ [CONFIG]: "{ not json" });
    const result = await ownerTrustOf(fs, ROOT, true);
    expect(result).toHaveProperty("error");
    expect(result).not.toHaveProperty("value");
  });
});
