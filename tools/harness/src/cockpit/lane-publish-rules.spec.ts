import { describe, expect, it } from "vitest";
import { unsafeTextsOf } from "./lane-publish.js";

function checked(stderr: string) {
  return {
    fs: { writeFile: async () => {}, remove: async () => {} },
    runner: {
      run: async () => ({
        code: stderr === "" ? 0 : 1,
        stdout: "",
        stderr,
      }),
    },
    root: "/repo",
  };
}

describe("the rules that refuse a free text", () => {
  it("names the field and the rule of each refused text, and never the text", async () => {
    const texts: [string, string][] = [
      ["$.first", "read /srv/invented/notes"],
      ["$.second", "an invented secret shape"],
      ["$.third", "clean"],
    ];

    expect(
      await unsafeTextsOf(checked("$.owner[1].text\n"), texts, "texts.json"),
    ).toEqual([
      { pointer: "$.first", rule: "path or address" },
      { pointer: "$.second", rule: "owner name or secret" },
    ]);
  });

  it("holds the one rule list beside the script", async () => {
    const texts: [string, string][] = [
      ["$.address", ["call 10.20.", "30.40"].join("")],
      ["$.name", ["call db.", "internal"].join("")],
      ["$.run", "abcdef1234".repeat(4)],
      ["$.link", "see https://github.com/corekraft/kore/issues/1"],
    ];

    expect(await unsafeTextsOf(checked(""), texts, "texts.json")).toEqual([
      { pointer: "$.address", rule: "path or address" },
      { pointer: "$.name", rule: "path or address" },
      { pointer: "$.run", rule: "owner name or secret" },
    ]);
  });
});
