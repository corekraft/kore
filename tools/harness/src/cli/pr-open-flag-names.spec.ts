import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { featureNamesOf, flagNamesOf } from "./pr-open-flag-names.js";
import { proseOf } from "./pr-open-prose.js";

vi.mock("./pr-open-prose.js", () => ({
  proseOf: vi.fn<typeof proseOf>(),
}));

beforeEach(() => {
  vi.mocked(proseOf).mockReset();
  vi.mocked(proseOf).mockImplementation((body) => body.split("\n"));
});

describe("flagNamesOf reads each backticked flag-shaped name in a PR body", () => {
  it("reads a backticked kebab-case name with a hyphen as a flag candidate", () => {
    expect(flagNamesOf("Turn on `platform-dns` first.")).toEqual([
      "platform-dns",
    ]);
  });

  it("ignores a backticked word with no hyphen, a command, a file name and a leading-dash option", () => {
    const body =
      "Run `main`, `mise run test-related x`, `pr-commands.ts` and `--dry-run`.";
    expect(flagNamesOf(body)).toEqual([]);
  });

  it("ignores the safety pattern names, which are declarations and not flags", () => {
    expect(
      flagNamesOf("Declared `no-behaviour-change` and `expand-contract`."),
    ).toEqual([]);
  });

  it("ignores the staged-release pattern name, which is a declaration and not a flag", () => {
    expect(flagNamesOf("Declared `staged-release` for the bump.")).toEqual([]);
  });

  it("reads no name from a line the prose reader drops", () => {
    vi.mocked(proseOf).mockReturnValue(["Kept `loop-kept`."]);
    expect(flagNamesOf("Kept `loop-kept`.\n`loop-dropped`")).toEqual([
      "loop-kept",
    ]);
  });

  it("reads each name once, however often the body repeats it", () => {
    expect(flagNamesOf("`loop-scorecard` and again `loop-scorecard`.")).toEqual(
      ["loop-scorecard"],
    );
  });
});

describe("featureNamesOf lists the flags one environment overlay declares", () => {
  it("lists the keys of the overlay's features map", () => {
    const text = JSON.stringify({
      name: "local",
      features: { "loop-scorecard": true, "platform-dns": false },
    });
    expect(
      featureNamesOf("infra/environments/local/environment.yaml", text),
    ).toEqual(["loop-scorecard", "platform-dns"]);
  });

  it("lists no names for an overlay with no features map", () => {
    const text = JSON.stringify({ name: "vps" });
    expect(
      featureNamesOf("infra/environments/vps/environment.yaml", text),
    ).toEqual([]);
  });

  it("refuses an overlay that is not a JSON object, naming its path", () => {
    expect(() =>
      featureNamesOf("infra/environments/vps/environment.yaml", "[1, 2]"),
    ).toThrow(JudgeError);
    expect(() =>
      featureNamesOf("infra/environments/vps/environment.yaml", "[1, 2]"),
    ).toThrow("infra/environments/vps/environment.yaml is not a JSON object");
  });
});
