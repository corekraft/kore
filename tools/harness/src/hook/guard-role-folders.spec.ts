import { beforeEach, describe, expect, it, vi } from "vitest";
import { commandOf, type OpenSegment } from "./guard-shell.js";
import { commandWord, heavyFolders } from "./guard-role-folders.js";

vi.mock("./guard-shell.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-shell.js")>()),
  commandOf: vi.fn(),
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
  vi.mocked(commandOf).mockReturnValue({ name: "harness", args: [] });
});

describe("commandWord: the word that runs, past its prefixes", () => {
  it.each([
    [["git", "add", "."], "git"],
    [["X=1", ".", "tools"], "."],
    [["if", ".", "tools"], "."],
    [["{", ".", "tools"], "."],
    [["(", "."], "."],
    [["!", "."], "."],
    [["builtin", "."], "."],
    [["command", "."], "."],
    [[">/dev/null", "."], "."],
    [[">", "/dev/null", "."], "."],
    [["2>&1", "."], "."],
    [["-p", "."], "."],
  ])("reads %j as the command %s", (words, command) => {
    expect(commandWord(words)).toBe(command);
  });

  it("reads nothing from words that are all prefixes", () => {
    expect(commandWord(["X=1", ">", "/dev/null"])).toBeUndefined();
  });
});

describe("heavyFolders: the folders a heavy run is judged in", () => {
  it("judges a heavy run with no cd in the start folder", () => {
    expect(heavyFolders(START, [segment(HEAVY)], [true])).toEqual([[START]]);
  });

  it("judges a heavy run after one cd in the folder that cd reaches", () => {
    vi.mocked(commandOf).mockReturnValue({ name: "cd", args: ["tools"] });

    expect(
      heavyFolders(
        START,
        [segment(["cd", "tools"], true), segment(HEAVY)],
        [false, true],
      ),
    ).toEqual([[], [TOOLS]]);
  });

  it("judges a heavy run after a chain in both folders once a ; ends the chain", () => {
    vi.mocked(commandOf).mockReturnValue({ name: "cd", args: ["tools"] });

    expect(
      heavyFolders(
        START,
        [segment(["cd", "tools"], true), segment(HEAVY), segment(HEAVY)],
        [false, true, true],
      ),
    ).toEqual([[], [TOOLS], [START, TOOLS]]);
  });

  it("refuses a cd joined by ; to the heavy run", () => {
    vi.mocked(commandOf).mockReturnValue({ name: "cd", args: ["tools"] });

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

  it("refuses a dot in command position as a folder change", () => {
    expect(
      heavyFolders(
        START,
        [segment(["X=1", ".", "tools"], true), segment(HEAVY)],
        [false, true],
      ),
    ).toBeUndefined();
  });
});
