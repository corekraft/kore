import { describe, expect, it } from "vitest";
import { serviceFlagKeysToRemove } from "./service-flag-release.js";

const SERVICE_FLAG = "undercurrent.cockpit-screen";
const FILE_FLAG = "platform.overlay-boolean";

describe("serviceFlagKeysToRemove lists each service flag that the state file still has a key for", () => {
  it("returns the key of a service flag that the state file still lists", () => {
    expect(
      serviceFlagKeysToRemove(
        [{ name: SERVICE_FLAG, source: "service" }],
        [SERVICE_FLAG],
      ),
    ).toEqual([SERVICE_FLAG]);
  });

  it("gives an empty list for a service flag that the state file does not list", () => {
    expect(
      serviceFlagKeysToRemove(
        [{ name: SERVICE_FLAG, source: "service" }],
        [FILE_FLAG],
      ),
    ).toEqual([]);
  });

  it("gives an empty list for a file flag that the state file still lists", () => {
    expect(
      serviceFlagKeysToRemove(
        [{ name: FILE_FLAG, source: "file" }],
        [FILE_FLAG],
      ),
    ).toEqual([]);
  });

  it("treats an entry with no source as a file flag, as the manifest parser does", () => {
    expect(serviceFlagKeysToRemove([{ name: FILE_FLAG }], [FILE_FLAG])).toEqual(
      [],
    );
  });

  it("keeps the order of the entries when several service flags are still listed", () => {
    expect(
      serviceFlagKeysToRemove(
        [
          { name: "first.service-flag", source: "service" },
          { name: FILE_FLAG, source: "file" },
          { name: "second.service-flag", source: "service" },
        ],
        ["second.service-flag", "first.service-flag", FILE_FLAG],
      ),
    ).toEqual(["first.service-flag", "second.service-flag"]);
  });
});
