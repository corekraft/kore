import { beforeEach, describe, expect, it, vi } from "vitest";
import { commandAt } from "../heavy/index.js";
import type { OpenSegment } from "./guard-shell.js";
import { heavyFolders } from "./guard-role-folders.js";

vi.mock("../heavy/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../heavy/index.js")>()),
  commandAt: vi.fn(),
}));

const START = "/repo";
const TOOLS = "/repo/tools";
const HEAVY = ["harness", "harness", "heavy-run", "--", "ls"];

const segment = (words: string[], andFollows?: boolean): OpenSegment => ({
  words,
  open: words.map(() => false),
  ...(andFollows === undefined ? {} : { andFollows }),
});

beforeEach(() => {
  vi.mocked(commandAt).mockReturnValue(0);
});

describe("heavyFolders: the folders a heavy run is judged in", () => {
  it("judges a heavy run with no cd in the start folder", () => {
    expect(heavyFolders(START, [segment(HEAVY)], [true])).toEqual([[START]]);
  });

  it("judges a heavy run after one cd in the folder that cd reaches", () => {
    expect(
      heavyFolders(
        START,
        [segment(["cd", "tools"], true), segment(HEAVY)],
        [false, true],
      ),
    ).toEqual([[], [TOOLS]]);
  });

  it("judges a heavy run after a chain in both folders once a ; ends the chain", () => {
    expect(
      heavyFolders(
        START,
        [segment(["cd", "tools"], true), segment(HEAVY), segment(HEAVY)],
        [false, true, true],
      ),
    ).toEqual([[], [TOOLS], [START, TOOLS]]);
  });

  it("refuses a cd joined by ; to the heavy run", () => {
    expect(
      heavyFolders(
        START,
        [segment(["cd", "tools"], false), segment(HEAVY)],
        [false, true],
      ),
    ).toBeUndefined();
  });

  it("refuses a cd that comes after the heavy run", () => {
    expect(
      heavyFolders(
        START,
        [segment(HEAVY, true), segment(["cd", "tools"])],
        [true, false],
      ),
    ).toBeUndefined();
  });
});

describe("heavyFolders: a cd that is not the first word", () => {
  it.each([
    ["!"],
    ["builtin"],
    ["command"],
    ["time"],
    ["time -p"],
    ["then"],
    ["{"],
    ["X=1"],
    [">/dev/null"],
    ["> /dev/null"],
    ["2>&1"],
  ])(
    "refuses a cd behind the prefix %s, where cd is not the first word",
    (prefix) => {
      const words = prefix.split(" ");
      vi.mocked(commandAt).mockReturnValue(words.length);

      expect(
        heavyFolders(
          START,
          [segment([...words, "cd", "tools"], true), segment(HEAVY)],
          [false, true],
        ),
      ).toBeUndefined();
    },
  );

  it("refuses a dot in command position as a folder change", () => {
    expect(
      heavyFolders(
        START,
        [segment([".", "tools"], true), segment(HEAVY)],
        [false, true],
      ),
    ).toBeUndefined();
  });
});
