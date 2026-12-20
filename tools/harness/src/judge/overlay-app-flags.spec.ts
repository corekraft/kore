import { describe, expect, it } from "vitest";
import { withAppFlags } from "./overlay-features.js";

const FLAG = "undercurrent.cockpit-screen";
const FLAGS_FILE = "infra/environments/nonprod/flags/undercurrent.json";
const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";

const fakeApi =
  (text: string) =>
  async (args: readonly string[]): Promise<string> => {
    const joined = args.join(" ");
    if (joined.includes("contents/infra/environments/nonprod?ref=")) {
      return "infra/environments/nonprod/flags\n";
    }
    if (joined.includes("contents/infra/environments/nonprod/flags?ref=")) {
      return `${FLAGS_FILE}\n`;
    }
    return joined.includes(FLAGS_FILE) ? text : "";
  };

describe("withAppFlags declares the app flags of each environment with its features", () => {
  it("merges the flags of each flags folder at the merge base and keeps every other feature", async () => {
    const api = fakeApi(JSON.stringify({ flags: { [FLAG]: false } }));
    expect(
      await withAppFlags(
        [
          { environment: "nonprod", features: { gateway: false } },
          { environment: "vps", features: {} },
        ],
        api,
        REPO,
        MERGE_BASE,
      ),
    ).toEqual([
      { environment: "nonprod", features: { gateway: false, [FLAG]: false } },
      { environment: "vps", features: {} },
    ]);
  });

  it("keeps an overlay whose features are unreadable", async () => {
    const api = fakeApi(JSON.stringify({ flags: { [FLAG]: false } }));
    expect(
      await withAppFlags(
        [{ environment: "nonprod", features: null }],
        api,
        REPO,
        MERGE_BASE,
      ),
    ).toEqual([{ environment: "nonprod", features: null }]);
  });

  it("refuses an app flag file that is not JSON and names the file", async () => {
    await expect(
      withAppFlags(
        [{ environment: "nonprod", features: {} }],
        fakeApi("flags: ["),
        REPO,
        MERGE_BASE,
      ),
    ).rejects.toThrow(
      /infra\/environments\/nonprod\/flags\/undercurrent\.json must be a JSON object/,
    );
  });
});
