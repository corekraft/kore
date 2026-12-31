import { describe, expect, it } from "vitest";
import { bindings, runs } from "./guard-process-kill-reader.js";

const QUOTED = [
  {
    name: "echo",
    args: ["a; b", "c; d"],
    xargs: false,
    words: ["echo", "a; b", "c; d"],
  },
];

const HEREDOC = [
  { name: "bash", args: [], xargs: false, words: ["bash"] },
  { name: "pkill", args: ["x"], xargs: false, words: ["pkill", "x"] },
];

const PKILL = {
  name: "pkill",
  args: ["x"],
  xargs: false,
  words: ["pkill", "x"],
};

const ECHO_SUBSTITUTION = {
  name: "echo",
  args: ["$(pkill x)"],
  xargs: false,
  words: ["echo", "$(pkill x)"],
};

const PGREP = {
  name: "pgrep",
  args: ["x"],
  xargs: false,
  words: ["pgrep", "x"],
};

const XARGS_KILL = {
  name: "kill",
  args: ["-9"],
  xargs: true,
  words: ["xargs", "-r", "-n1", "kill", "-9"],
};

const EVAL = {
  name: "eval",
  args: ["pkill", "x"],
  xargs: false,
  words: ["eval", "pkill", "x"],
};

const FOR_RUN = {
  name: "for",
  args: ["p", "in", "356", "872"],
  xargs: false,
  words: ["for", "p", "in", "356", "872"],
};

const READ_RUN = {
  name: "read",
  args: ["pid", "cmd"],
  xargs: false,
  words: ["while", "read", "pid", "cmd"],
};

const ASSIGNMENT_RUN = {
  name: "pkill",
  args: ["x"],
  xargs: false,
  words: ["A=1", "B=two words", "sudo", "-n", "pkill", "x"],
};

describe("the process-kill reader: runs", () => {
  it("reads quoted words as whole arguments", () => {
    expect(runs("echo \"a; b\" 'c; d'")).toEqual(QUOTED);
  });

  it("reads a shell heredoc body", () => {
    expect(runs("bash <<EOF\npkill x\nEOF")).toEqual(HEREDOC);
  });

  it("reads a command substitution as two runs", () => {
    expect(runs("echo $(pkill x)")).toEqual([PKILL, ECHO_SUBSTITUTION]);
  });

  it("reads a pipeline with xargs as two runs", () => {
    expect(runs("pgrep x | xargs -r -n1 kill -9")).toEqual([PGREP, XARGS_KILL]);
  });

  it("reads an eval input as a command run", () => {
    expect(runs("eval pkill x")).toEqual([EVAL, PKILL]);
  });
});

describe("the process-kill reader: bindings", () => {
  it("gives a value to each for variable", () => {
    expect(bindings(FOR_RUN)).toEqual([
      ["p", "356"],
      ["p", "872"],
    ]);
  });

  it("gives an empty value to each read name", () => {
    expect(bindings(READ_RUN)).toEqual([
      ["pid", ""],
      ["cmd", ""],
    ]);
  });

  it("gives each assignment its value", () => {
    expect(bindings(ASSIGNMENT_RUN)).toEqual([
      ["A", "1"],
      ["B", "two words"],
    ]);
  });
});
