import { describe, expect, it, vi } from "vitest";
import { MemoryFileSystem } from "../testing/index.js";
import { factoryRolesFor } from "./guard-factory.js";
import { localFlagOn } from "./guard-local-flag.js";

vi.mock("./guard-local-flag.js");

/** A typed file system the unit only passes on to its mocked flag read. */
const fs = new MemoryFileSystem();

describe("factoryRolesFor: the factory-roles flag, read only for a flagged role", () => {
  it("reads the local overlay's factory-roles flag for the advisor", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);

    await expect(factoryRolesFor(fs, "/repo", "advisor")).resolves.toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(fs, "/repo", "factory-roles");
  });

  it("is off for the advisor while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);

    await expect(factoryRolesFor(fs, "/repo", "advisor")).resolves.toBe(false);
  });

  it.each([["writer"], ["reader"], [undefined], [7]])(
    "reads no overlay for %j, which the flag does not bind",
    async (role) => {
      await expect(factoryRolesFor(fs, "/repo", role)).resolves.toBe(false);
      expect(localFlagOn).not.toHaveBeenCalled();
    },
  );
});
