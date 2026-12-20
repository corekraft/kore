import { describe, expect, it, vi } from "vitest";
import { appFlagsOf, withAppFlags } from "./overlay-features.js";

const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const FLAG = "undercurrent.cockpit-screen";
const FLAGS_FILE = "infra/environments/nonprod/flags/undercurrent.json";

const NOT_FOUND = new Error("gh: Not Found (HTTP 404)");

function fakeApi(texts: Record<string, string>) {
  return vi.fn(async (args: readonly string[]) => {
    const joined = args.join(" ");
    if (joined.includes("contents/infra/environments/nonprod?ref=")) {
      return "infra/environments/nonprod/flags\n";
    }
    if (joined.includes("contents/infra/environments/vps?ref=")) {
      return "";
    }
    if (joined.includes("contents/infra/environments/nonprod/flags?ref=")) {
      return `${FLAGS_FILE}\n`;
    }
    const path = /contents\/([^?\s]+)\?ref=/.exec(joined)?.[1];
    if (path !== undefined && path in texts) {
      return texts[path] ?? "";
    }
    throw NOT_FOUND;
  });
}

describe("appFlagsOf reads the app flag files of each environment at the merge base", () => {
  it("returns the flags of each app flag file and skips an environment with no flags folder", async () => {
    const api = fakeApi({
      [FLAGS_FILE]: JSON.stringify({ flags: { [FLAG]: false } }),
    });
    expect(await appFlagsOf(api, REPO, MERGE_BASE, ["nonprod", "vps"])).toEqual(
      [{ environment: "nonprod", features: { [FLAG]: false } }],
    );
  });

  it("refuses an app flag file that is not JSON and names the file", async () => {
    const api = fakeApi({ [FLAGS_FILE]: "flags: [" });
    await expect(
      appFlagsOf(api, REPO, MERGE_BASE, ["nonprod"]),
    ).rejects.toThrow(
      /infra\/environments\/nonprod\/flags\/undercurrent\.json must be a JSON object/,
    );
  });
});

describe("withAppFlags declares the app flags with the features of their environment", () => {
  it("merges each environment's app flags into its features and keeps the rest", () => {
    expect(
      withAppFlags(
        [
          { environment: "nonprod", features: { gateway: false } },
          { environment: "vps", features: null },
        ],
        [{ environment: "nonprod", features: { [FLAG]: false } }],
      ),
    ).toEqual([
      { environment: "nonprod", features: { gateway: false, [FLAG]: false } },
      { environment: "vps", features: null },
    ]);
  });
});
