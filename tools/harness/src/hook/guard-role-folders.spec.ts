import { describe, expect, it } from "vitest";
import { commandWord } from "./guard-role-folders.js";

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
