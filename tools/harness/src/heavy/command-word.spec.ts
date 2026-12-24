import { describe, expect, it } from "vitest";
import { commandAt } from "./command-word.js";

describe("commandAt: the index of the word that runs, past its prefixes", () => {
  it.each([
    [["git", "add", "."], 0],
    [["nohup", "x"], 0],
    [["X=1", ".", "tools"], 1],
    [["FOO=1", "harness"], 1],
    [["then", "harness"], 1],
    [["if", ".", "tools"], 1],
    [["{", "."], 1],
    [["(", "."], 1],
    [["!", "."], 1],
    [["builtin", "."], 1],
    [["command", "."], 1],
    [[">/dev/null", "."], 1],
    [[">", "/dev/null", "."], 2],
    [["2>/dev/null", "."], 1],
    [["2>&1", "."], 1],
    [["-p", "."], 1],
    [["time", "-p", "."], 2],
  ])("finds the command word of %j at index %i", (words, index) => {
    expect(commandAt(words)).toBe(index);
  });

  it("finds no command word in words that are all prefixes", () => {
    expect(commandAt(["X=1", ">", "/dev/null"])).toBeUndefined();
  });
});
